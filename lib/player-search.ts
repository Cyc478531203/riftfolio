import { z } from "zod";
import {
  isHistoryLimit,
  isPracticeGame,
  type RecentMatch,
} from "../domain/history";
import { isRemake, laneOf, runeChoice, scoreboard } from "./match-data";
import {
  parseQuery,
  sameID,
  type Query,
  type SearchResponse,
} from "../domain/lookup";

type Sources = Pick<
  Cloudflare.Env,
  "RIOT_API_KEY" | "CN_MATCH_URL" | "CN_MATCH_TOKEN"
>;
export function configuredSources(env: Sources) {
  return {
    cn: !!(env.CN_MATCH_URL && env.CN_MATCH_TOKEN),
    riot: !!env.RIOT_API_KEY,
  };
}
const natural = z.number().int().nonnegative().safe();
const performance = z.object({
  championId: natural.positive(),
  win: z.boolean(),
  kills: natural,
  deaths: natural,
  assists: natural,
});
const match = z
  .object({
    gameCreation: natural.positive(),
    gameDuration: natural.positive(),
    queueId: natural,
    gameType: z.string(),
    participants: z.array(
      performance.extend({ puuid: z.string() }).passthrough(),
    ),
  })
  .passthrough();
const identity = z.object({ gameName: z.string(), tagLine: z.string() });
const account = identity.extend({
  puuid: z.string().regex(/^[A-Za-z0-9_-]{20,128}$/),
});
const matchIds = z.array(z.string().regex(/^[A-Z0-9]+_[0-9]+$/)).max(20);
const mainland = identity.extend({
  privacy: z.enum(["PUBLIC", "PRIVATE"]),
  summonerLevel: natural.nullish(),
  games: z
    .array(match.omit({ participants: true }).merge(performance).passthrough())
    .max(100)
    .optional(),
});
type Row = z.infer<typeof performance> &
  Pick<
    z.infer<typeof match>,
    "gameCreation" | "gameDuration" | "queueId" | "gameType"
  >;

function summarize(row: Row, source: unknown = row): RecentMatch[] {
  if (
    row.gameType !== "MATCHED_GAME" ||
    row.queueId === 0 ||
    isPracticeGame(source)
  )
    return [];
  const lane = laneOf(row, row.queueId);
  const board = scoreboard(source);
  return [
    {
      ...(lane ? { lane } : {}),
      ...(isRemake(source) ? { remake: true } : {}),
      ...(board ? { scoreboard: board } : {}),
      ...runeChoice(row),
      started: row.gameCreation,
      seconds: row.gameDuration,
      queue: row.queueId,
      champion: row.championId,
      kills: row.kills,
      deaths: row.deaths,
      assists: row.assists,
      win: row.win,
    },
  ];
}
function result(
  q: Query,
  raw: z.infer<typeof identity>,
  games: RecentMatch[],
  level: number | null = null,
  partial = false,
): SearchResponse {
  const name = raw.gameName,
    tag = raw.tagLine;
  if (!sameID(q, { name, tag })) return { status: 404 };
  return {
    status: 200,
    data: {
      player: {
        id: `public-${q.region}-${name}#${tag}`,
        name,
        tag,
        level,
        avatar: null,
        profileIconId: null,
      },
      games: games.sort((a, b) => b.started - a.started),
      partial,
    },
  };
}
class SourceError extends Error {
  constructor(readonly status: 404 | 429 | 502) {
    super();
  }
}
async function json(response: Response): Promise<unknown> {
  if (!response.ok)
    throw new SourceError(
      response.status === 404 || response.status === 429
        ? response.status
        : 502,
    );
  return response.json();
}

export async function onlineLookup(
  input: unknown,
  env: Sources,
  send: typeof fetch = fetch,
): Promise<SearchResponse> {
  const query = parseQuery(input);
  if (!query || query.region === "local") return { status: 400 };
  const { region, name, tag } = query;
  const { offset = 0, limit = 20 } = input as Record<string, unknown>;
  if (
    !isHistoryLimit(limit) ||
    typeof offset !== "number" ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset % 20 !== 0 ||
    offset >= limit ||
    (region === "cn" && offset !== 0)
  )
    return { status: 400 };
  const init = {
    signal: AbortSignal.timeout(11000),
    redirect: "error",
    cache: "no-store",
  } as const;
  try {
    if (region === "cn") {
      // Operator-configured adapter for an authorized mainland provider.
      // No fallback to another region, local account or example player.
      if (!env.CN_MATCH_URL || !env.CN_MATCH_TOKEN) return { status: 503 };
      const url = new URL(env.CN_MATCH_URL);
      if (url.protocol !== "https:" || url.username || url.password)
        return { status: 503 };
      const res = await send(url.href, {
        ...init,
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + env.CN_MATCH_TOKEN,
        },
        body: JSON.stringify({
          gameName: name,
          tagLine: tag,
          ...(limit !== 20 ? { limit } : {}),
        }),
      });
      const profile = mainland.parse(await json(res));
      if (profile.privacy !== "PUBLIC") return { status: 403 };
      if (!profile.games) return { status: 502 };
      return result(
        query,
        profile,
        profile.games.flatMap((row) => summarize(row)).slice(0, limit),
        profile.summonerLevel,
      );
    }
    if (!env.RIOT_API_KEY) return { status: 503 };
    const headers = { "X-Riot-Token": env.RIOT_API_KEY };
    const get = async (host: string, path: string) =>
      json(
        await send(`https://${host}.api.riotgames.com${path}`, {
          ...init,
          headers,
        }),
      );
    const player = account.parse(
      await get(
        region === "sea" ? "asia" : region,
        `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${tag}`,
      ),
    );
    if (!sameID(query, { name: player.gameName, tag: player.tagLine }))
      return { status: 404 };
    const ids = matchIds.parse(
      await get(
        region,
        `/lol/match/v5/matches/by-puuid/${player.puuid}/ids?start=${offset}&count=${Math.min(20, limit - offset)}`,
      ),
    );
    const games: RecentMatch[] = [];
    let missed = 0;
    // Limit parallel upstream reads and stop on provider throttling.
    for (let i = 0; i < ids.length; i += 3) {
      const batch = await Promise.allSettled(
        ids.slice(i, i + 3).map(async (id) => {
          const { info } = z
            .object({ info: match })
            .parse(await get(region, "/lol/match/v5/matches/" + id));
          const target = info.participants.filter(
            (p) => p.puuid === player.puuid,
          );
          if (target.length !== 1) throw new SourceError(502);
          return summarize({ ...info, ...target[0] }, info);
        }),
      );
      for (const entry of batch) {
        if (entry.status === "fulfilled") games.push(...entry.value);
        else if (
          entry.reason instanceof SourceError &&
          entry.reason.status === 429
        )
          throw entry.reason;
        else missed++;
      }
    }
    if (missed && !games.length) return { status: 502 };
    const response = result(query, player, games, null, missed > 0);
    if (response.status === 200)
      response.data.more = ids.length === 20 && offset + 20 < limit;
    return response;
  } catch (error) {
    return { status: error instanceof SourceError ? error.status : 502 };
  }
}

export async function handleSearch(
  req: Request,
  env: Sources,
  send: typeof fetch = fetch,
) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  function reject(status: number) {
    return new Response(null, { status, headers });
  }
  if (
    req.method !== "POST" ||
    req.headers.get("origin") !== new URL(req.url).origin
  )
    return reject(403);
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || ""))
    return reject(415);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > 1024)
    return reject(400);
  const input = await req.json().catch(() => null);
  const answer = await onlineLookup(input, env, send);
  return answer.status === 200
    ? Response.json(answer.data, { headers })
    : reject(answer.status);
}

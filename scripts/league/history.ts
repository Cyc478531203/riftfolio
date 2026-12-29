import { z } from "zod";
import type { RecentMatch } from "../../domain/history";
import { publicProfile } from "./profile";
import { historyRoute, readClient, riotRoot, sessionReader } from "./client";

const count = z.number().int().nonnegative().safe();
const match = z.object({
  gameCreation: count.positive(),
  gameDuration: count.positive(),
  queueId: count,
  participants: z
    .array(
      z.object({
        championId: count.positive(),
        stats: z.object({
          win: z.boolean(),
          kills: count,
          deaths: count,
          assists: count,
        }),
      }),
    )
    .length(1),
});

export function recentMatches(payload: unknown): RecentMatch[] | null {
  const page = z
    .object({ games: z.object({ games: z.array(z.unknown()) }) })
    .safeParse(payload);
  if (!page.success) return null;
  const rows = page.data.games.games;
  const result: RecentMatch[] = [];
  for (const row of rows) {
    // This endpoint returns only the active participant. Never infer who
    // the player is from the order of a full roster.
    const parsed = match.safeParse(row);
    if (!parsed.success) continue;
    const { gameCreation, gameDuration, queueId, participants } = parsed.data;
    const self = participants[0];
    result.push({
      started: gameCreation,
      seconds: gameDuration,
      queue: queueId,
      champion: self.championId,
      ...self.stats,
    });
  }
  if (rows.length && !result.length) return null;
  return result.sort((a, b) => b.started - a.started).slice(0, 20);
}

type HistoryResult =
  | { status: 200; games: RecentMatch[] }
  | { status: 401 | 503 };
export function createHistoryReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
) {
  return async (expected: string): Promise<HistoryResult> => {
    try {
      const session = await discover();
      if (!session || session === "multiple") return { status: 401 };
      const ca = await root();
      const currentId = async () => {
        const raw = await read(
          session,
          ca,
          "/lol-summoner/v1/current-summoner",
        );
        return raw && publicProfile(JSON.parse(raw.toString("utf8")))?.id;
      };
      // The header is only a stale-view guard. The client, never the
      // browser, determines the account and the fixed history endpoint.
      if ((await currentId()) !== expected) return { status: 401 };
      const raw = await read(session, ca, historyRoute);
      const games = raw && recentMatches(JSON.parse(raw.toString("utf8")));
      if (!games) return { status: 503 };
      const active = await discover();
      if (
        !active ||
        active === "multiple" ||
        active.port !== session.port ||
        active.password !== session.password ||
        (await currentId()) !== expected
      )
        return { status: 401 };
      return { status: 200, games };
    } catch {
      return { status: 503 };
    }
  };
}

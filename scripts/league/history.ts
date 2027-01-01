import type { MatchSource, MatchIndex } from "./matchIndex";
import { sgpHistory } from "./sgp";
import { SgpDenied } from "./sgpTransport";
import { inventory } from "../../lib/equipment";
import { z } from "zod";
import { laneOf, isRemake, runeChoice } from "../../lib/match-data";
import {
  isPracticeGame,
  type RecentMatch,
  type HistoryLimit,
  type LocalHistorySource,
} from "../../domain/history";
import type { AssignedLane } from "./positions";
import type { Role } from "../../domain/champions";
import { publicProfile } from "./profile";
import {
  type ClientRoute,
  readClient,
  riotRoot,
  sessionReader,
} from "./client";

const count = z.number().int().nonnegative().safe();
const match = z.object({
  gameCreation: count.positive(),
  gameId: z.unknown(),
  gameDuration: count.positive(),
  queueId: count,
  gameType: z.string().optional(),
  isCustomGame: z.boolean().optional(),
  participantIdentities: z
    .array(
      z.object({
        player: z.object({ puuid: z.string().optional() }).nullish(),
      }),
    )
    .optional(),
  participants: z
    .array(
      z.object({
        championId: count.positive(),
        assignedPosition: z.unknown(),
        selectedPosition: z.unknown(),
        teamPosition: z.unknown(),
        individualPosition: z.unknown(),
        spell1Id: z.unknown(),
        spell2Id: z.unknown(),
        timeline: z.unknown(),
        stats: z.object({
          assignedPosition: z.unknown(),
          selectedPosition: z.unknown(),
          teamPosition: z.unknown(),
          individualPosition: z.unknown(),
          roleBoundItem: z.unknown(),
          item0: z.unknown(),
          item1: z.unknown(),
          item2: z.unknown(),
          item3: z.unknown(),
          item4: z.unknown(),
          item5: z.unknown(),
          perk0: z.unknown(),
          perkSubStyle: z.unknown(),
          perkSubstyle: z.unknown(),
          perk4: z.unknown(),
          perk5: z.unknown(),
          win: z.boolean(),
          kills: count,
          deaths: count,
          assists: count,
        }),
      }),
    )
    .length(1),
});

type Participant = z.infer<typeof match>["participants"][number];

function equipment(self: Participant) {
  const items = inventory(self.stats).filter(Boolean);
  return items.length ? { items } : {};
}

type PositionLookup = (game: number) => Role | undefined;
function parsePage(
  payload: unknown,
  publicTarget?: string,
  offset = 0,
  assigned?: PositionLookup,
) {
  const page = z
    .object({ games: z.object({ games: z.array(z.unknown()) }) })
    .safeParse(payload);
  if (!page.success) return null;
  const rows = page.data.games.games;
  const result: { game: RecentMatch; id?: number }[] = [];
  let excluded = 0;
  let skippedPractice = false;
  for (const row of rows) {
    if (isPracticeGame(row)) {
      excluded++;
      skippedPractice = true;
      continue;
    }
    // This endpoint returns only the active participant. Never infer who
    // the player is from the order of a full roster.
    const parsed = match.safeParse(row);
    if (!parsed.success) continue;
    const { gameCreation, gameDuration, queueId, participants } = parsed.data;
    if (publicTarget) {
      const {
        gameType,
        isCustomGame,
        participantIdentities: identities,
      } = parsed.data;
      if (!queueId || isCustomGame || gameType !== "MATCHED_GAME") {
        excluded++;
        continue;
      }
      if (
        identities &&
        (identities.length > 1 ||
          (identities[0]?.player?.puuid &&
            identities[0].player.puuid !== publicTarget))
      )
        continue;
    }
    const self = participants[0];
    const rawId = parsed.data.gameId;
    const id =
      typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : rawId;
    const slot =
      !publicTarget && typeof id === "number" ? assigned?.(id) : undefined;
    const lane = laneOf(self, queueId, slot);
    result.push({
      id:
        typeof id === "number" && Number.isSafeInteger(id) && id > 0
          ? id
          : undefined,
      game: {
        ...(offset ? { page: offset } : {}),
        ...(isRemake(row) ? { remake: true } : {}),
        ...(lane ? { lane } : {}),
        started: gameCreation,
        seconds: gameDuration,
        queue: queueId,
        champion: self.championId,
        kills: self.stats.kills,
        deaths: self.stats.deaths,
        assists: self.stats.assists,
        win: self.stats.win,
        ...runeChoice(self.stats),
        ...(!publicTarget && equipment(self)),
      },
    });
  }
  if (rows.length > excluded && !result.length) return null;
  // Clients can include the end index (21 entries). Keep that extra game
  // until the requested window is full and de-duplicate overlapping pages.
  return {
    rows: result.sort((a, b) => b.game.started - a.game.started).slice(0, 100),
    more: rows.length >= 20,
    skippedPractice,
  };
}
export function recentMatches(payload: unknown, publicTarget?: string) {
  return (
    parsePage(payload, publicTarget)
      ?.rows.slice(0, 20)
      .map((r) => r.game) ?? null
  );
}

export async function readPage(
  get: LocalRead,
  offset: number,
  publicTarget?: string,
  assigned?: PositionLookup,
) {
  const raw = await get(
    `/lol-match-history/v1/products/lol/${publicTarget ?? "current-summoner"}/matches?begIndex=${offset}&endIndex=${offset + 20}`,
  );
  return (
    raw &&
    parsePage(JSON.parse(raw.toString("utf8")), publicTarget, offset, assigned)
  );
}

export async function readPages(
  get: LocalRead,
  limit: HistoryLimit,
  publicTarget?: string,
  assigned?: PositionLookup,
  index?: ReturnType<MatchIndex>,
) {
  const games = new Map<number, RecentMatch>();
  // A practice game consumes an upstream slot, not a slot in the user's
  // window. Backfill from later pages within the client's 100-row range.
  let skippedPractice = false;
  for (let offset = 0; offset < 100; offset += 20) {
    const page = await readPage(get, offset, publicTarget, assigned).catch(
      () => null,
    );
    if (!page)
      return offset ? { games: [...games.values()], partial: true } : null;
    skippedPractice ||= page.skippedPractice;
    const before = games.size;
    for (const entry of page.rows) {
      const { game } = entry;
      if (games.has(game.started)) continue;
      games.set(game.started, game);
      index?.remember(entry);
    }
    if (
      !page.more ||
      games.size >= limit ||
      (!skippedPractice && offset + 20 >= limit)
    )
      break;
    if (page.rows.length && before === games.size)
      return { games: [...games.values()], partial: true };
  }
  return {
    games: [...games.values()]
      .sort((a, b) => b.started - a.started)
      .slice(0, limit),
  };
}

type HistoryResult =
  | {
      status: 200;
      games: RecentMatch[];
      partial?: boolean;
      source?: LocalHistorySource;
    }
  | { status: 401 | 403 | 503 };
export async function preferredHistory(
  get: LocalRead,
  viewer: string,
  owner: string,
  limit: HistoryLimit,
  source?: MatchSource,
  target?: string,
  assigned?: PositionLookup,
) {
  const index = source?.matches(owner, target);
  if (source?.sgp) {
    const result = await sgpHistory(
      { open: source.sgp, get, viewer, target, index, assigned },
      limit,
    );
    if (result) return result;
  }
  const local = await readPages(get, limit, target, assigned, index);
  return (
    local && {
      ...local,
      ...(source?.sgp ? { source: "lcu-fallback" as const } : {}),
    }
  );
}
export type LocalRead = (route: ClientRoute) => Promise<Buffer | null>;
export function withAccount<T>(
  task: (read: LocalRead, viewer: string) => Promise<T>,
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
) {
  return async (expected: string): Promise<T | { status: 401 | 403 | 503 }> => {
    try {
      const session = await discover();
      if (!session || session === "multiple") return { status: 401 };
      const ca = await root();
      const current = async () => {
        const raw = await read(
          session,
          ca,
          "/lol-summoner/v1/current-summoner",
        );
        const data = raw && JSON.parse(raw.toString("utf8"));
        return {
          id: publicProfile(data)?.id,
          puuid: typeof data?.puuid === "string" ? data.puuid : "",
        };
      };
      // The header is only a stale-view guard. The client, never the
      // browser, determines the signed-in account for both local reads.
      const viewer = await current();
      if (viewer.id !== expected) return { status: 401 };
      const result = await task(
        (route) => read(session, ca, route),
        viewer.puuid,
      );
      const active = await discover();
      if (
        !active ||
        active === "multiple" ||
        active.port !== session.port ||
        active.password !== session.password ||
        (await current()).id !== expected
      )
        return { status: 401 };
      return result;
    } catch (error) {
      if (error instanceof SgpDenied) return { status: 403 };
      return { status: 503 };
    }
  };
}
export function createHistoryReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
  assigned?: AssignedLane,
  source?: MatchSource,
) {
  return (expected: string, limit: HistoryLimit = 20) =>
    withAccount<HistoryResult>(
      async (get, viewer) => {
        const result = await preferredHistory(
          get,
          viewer,
          expected,
          limit,
          source,
          undefined,
          (game) => assigned?.(expected, game),
        );
        return result ? { status: 200, ...result } : { status: 503 };
      },
      discover,
      root,
      read,
    )(expected);
}

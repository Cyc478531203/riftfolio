import { z } from "zod";
import type { Role } from "../../domain/champions";
import type { RecentMatch } from "../../domain/history";
import { publicProfile } from "./profile";
import {
  historyRoute,
  type ClientRoute,
  readClient,
  riotRoot,
  sessionReader,
} from "./client";

const count = z.number().int().nonnegative().safe();
const match = z.object({
  gameCreation: count.positive(),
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
        teamPosition: z.unknown(),
        individualPosition: z.unknown(),
        timeline: z.object({ lane: z.unknown(), role: z.unknown() }).catch({}),
        stats: z.object({
          item0: z.unknown(),
          item1: z.unknown(),
          item2: z.unknown(),
          item3: z.unknown(),
          item4: z.unknown(),
          item5: z.unknown(),
          perk0: z.unknown(),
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

function laneOf(self: Participant): Role | undefined {
  for (const position of [self.teamPosition, self.individualPosition]) {
    switch (position) {
      case "TOP":
        return "上单";
      case "JUNGLE":
        return "打野";
      case "MID":
      case "MIDDLE":
        return "中单";
      case "BOTTOM":
        return "下路";
      case "UTILITY":
      case "SUPPORT":
        return "辅助";
    }
  }
  const { lane, role } = self.timeline;
  if (lane === "BOTTOM" || lane === "BOT") {
    if (role === "DUO_SUPPORT") return "辅助";
    if (role === "DUO_CARRY") return "下路";
  }
  if (lane === "TOP") return "上单";
  if (lane === "JUNGLE") return "打野";
  if (lane === "MIDDLE" || lane === "MID") return "中单";
}

function preferences(self: Participant, queue: number) {
  if (![400, 420, 430, 440, 490].includes(queue)) return {};
  const lane = laneOf(self);
  if (!lane) return {};
  const valid = (id: unknown): id is number =>
    typeof id === "number" && Number.isSafeInteger(id) && id > 0 && id < 100000;
  const { item0, item1, item2, item3, item4, item5, perk0 } = self.stats;
  const items = [item0, item1, item2, item3, item4, item5].filter(valid);
  return {
    lane,
    ...(items.length ? { items } : {}),
    ...(valid(perk0) ? { keystone: perk0 } : {}),
  };
}

export function recentMatches(
  payload: unknown,
  publicTarget?: string,
): RecentMatch[] | null {
  const page = z
    .object({ games: z.object({ games: z.array(z.unknown()) }) })
    .safeParse(payload);
  if (!page.success) return null;
  const rows = page.data.games.games;
  const result: RecentMatch[] = [];
  let excluded = 0;
  for (const row of rows) {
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
    result.push({
      started: gameCreation,
      seconds: gameDuration,
      queue: queueId,
      champion: self.championId,
      kills: self.stats.kills,
      deaths: self.stats.deaths,
      assists: self.stats.assists,
      win: self.stats.win,
      ...(!publicTarget && preferences(self, queueId)),
    });
  }
  if (rows.length > excluded && !result.length) return null;
  return result.sort((a, b) => b.started - a.started).slice(0, 20);
}

type HistoryResult =
  | { status: 200; games: RecentMatch[] }
  | { status: 401 | 503 };
export type LocalRead = (route: ClientRoute) => Promise<Buffer | null>;
export function withAccount<T>(
  task: (read: LocalRead) => Promise<T>,
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
) {
  return async (expected: string): Promise<T | { status: 401 | 503 }> => {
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
      // browser, determines the signed-in account for both local reads.
      if ((await currentId()) !== expected) return { status: 401 };
      const result = await task((route) => read(session, ca, route));
      const active = await discover();
      if (
        !active ||
        active === "multiple" ||
        active.port !== session.port ||
        active.password !== session.password ||
        (await currentId()) !== expected
      )
        return { status: 401 };
      return result;
    } catch {
      return { status: 503 };
    }
  };
}
export function createHistoryReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
) {
  return withAccount<HistoryResult>(
    async (get) => {
      const raw = await get(historyRoute);
      const games = raw && recentMatches(JSON.parse(raw.toString("utf8")));
      return games ? { status: 200, games } : { status: 503 };
    },
    discover,
    root,
    read,
  );
}

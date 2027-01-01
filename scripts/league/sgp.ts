import { z } from "zod";
import { inventory } from "../../lib/equipment";
import { laneOf, runeChoice, scoreboard, isRemake } from "../../lib/match-data";
import {
  isPracticeGame,
  type HistoryLimit,
  type RecentMatch,
  type Scoreboard,
} from "../../domain/history";
import {
  pageSize,
  scanLimit,
  SgpDenied,
  type OpenHistory,
} from "./sgpTransport";
import type { LocalRead } from "./history";
import type { MatchIndex } from "./matchIndex";
import type { Role } from "../../domain/champions";

const count = z.number().int().nonnegative().safe();
const row = z.object({
  metadata: z.object({ private: z.boolean() }),
  json: z
    .object({
      gameId: count.positive(),
      gameCreation: count.positive().max(8640000000000000),
      gameType: z.string(),
      gameDuration: count.positive(),
      queueId: count,
      participants: z.array(z.record(z.unknown())).max(32),
    })
    .passthrough(),
});
const participant = z.object({
  kills: count,
  deaths: count,
  assists: count,
  win: z.boolean(),
  championId: count.positive(),
});
const envelope = z.object({ games: z.array(z.unknown()).max(pageSize) });
type Entry = { id: number; game: RecentMatch; board?: Scoreboard };
type Options = {
  get: LocalRead;
  viewer: string;
  target?: string;
  assigned?: (game: number) => Role | undefined;
  index?: ReturnType<MatchIndex>;
  open: OpenHistory;
};

function parseEntry(
  { metadata, json: g }: z.infer<typeof row>,
  options: Options,
  offset: number,
): Entry | "skip" | "invalid" {
  if (isPracticeGame(g)) return "skip";
  if (
    options.target &&
    (metadata.private ||
      g.gameType !== "MATCHED_GAME" ||
      !g.queueId ||
      g.isCustomGame === true)
  )
    return "skip";
  const participants = g.participants.filter(
    (p) => p.puuid === (options.target ?? options.viewer),
  );
  if (participants.length !== 1) return "invalid";
  const p = participants[0];
  if (options.target && (p.isAnonymous === true || p.privacy === "PRIVATE"))
    return "skip";
  const stats = participant.safeParse(p);
  if (!stats.success) return "invalid";
  const assigned = !options.target ? options.assigned?.(g.gameId) : undefined;
  const lane = laneOf(p, g.queueId, assigned);
  const items = options.target ? [] : inventory(p).filter(Boolean);
  const { championId, ...performance } = stats.data;
  const board = scoreboard(g);
  return {
    id: g.gameId,
    board,
    game: {
      started: g.gameCreation,
      seconds: g.gameDuration,
      queue: g.queueId,
      champion: championId,
      ...performance,
      ...runeChoice(p),
      sgpPage: offset,
      ...(lane ? { lane } : {}),
      ...(items.length ? { items } : {}),
      ...(isRemake(g) ? { remake: true } : {}),
      ...(!options.target && board ? { scoreboard: board } : {}),
    },
  };
}

export async function sgpHistory(
  options: Options,
  limit: HistoryLimit,
  singlePage?: number,
) {
  const games = new Map<number, Entry>();
  const seen = new Set<number>();
  let partial = false;
  let received = false;
  try {
    const read = await options.open(
      options.get,
      options.viewer,
      options.target ?? options.viewer,
    );
    if (!read) return null;
    for (let offset = singlePage ?? 0; offset < scanLimit; offset += pageSize) {
      const page = envelope.parse(await read(offset));
      received = true;
      const before = seen.size;
      for (const raw of page.games) {
        const parsed = row.safeParse(raw);
        if (!parsed.success) {
          partial = true;
          continue;
        }
        const id = parsed.data.json.gameId;
        if (seen.has(id)) continue;
        seen.add(id);
        const entry = parseEntry(parsed.data, options, offset);
        if (entry === "invalid") {
          partial = true;
          continue;
        }
        if (entry === "skip") continue;
        games.set(entry.game.started, entry);
      }
      if (
        singlePage !== undefined ||
        games.size >= limit ||
        page.games.length < pageSize
      )
        break;
      // A full page of practice games must not be mistaken for end of history.
      if (before === seen.size || offset + pageSize >= scanLimit) {
        partial = true;
        break;
      }
    }
  } catch (error) {
    if (error instanceof SgpDenied) throw error;
    if (!received) return null;
    partial = true;
  }
  const entries = [...games.values()]
    .sort((a, b) => b.game.started - a.game.started)
    .slice(0, limit);
  for (const entry of entries) options.index?.remember(entry);
  return {
    games: entries.map((entry) => entry.game),
    partial,
    source: "sgp" as const,
  };
}

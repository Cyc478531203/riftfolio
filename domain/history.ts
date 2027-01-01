import { roles, type Role } from "./champions";
import type { RuneChoice } from "./runes";

export const historyLimits = [20, 50, 100] as const;
export type HistoryLimit = (typeof historyLimits)[number];
export type LocalHistorySource = "sgp" | "lcu" | "lcu-fallback";
export function isHistoryLimit(value: unknown): value is HistoryLimit {
  return value === 20 || value === 50 || value === 100;
}

// The local Practice Tool can report CUSTOM_GAME with isCustomGame=false.
// Match the queue or the mode, never infer practice from duration or team size.
export function isPracticeGame(raw: unknown) {
  if (!raw || typeof raw !== "object") return false;
  const { queueId, queue, gameMode } = raw as Record<string, unknown>;
  return (
    queueId === 3140 ||
    queue === 3140 ||
    (typeof gameMode === "string" && /^PRACTICE_?TOOL$/i.test(gameMode.trim()))
  );
}

export type ScoreRow = RuneChoice & {
  side: "blue" | "red";
  champion: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  name?: string;
  tag?: string;
  items?: number[];
  trinket?: number;
  lane?: Role;
};

// Keep confirmed slots fixed. Unresolved players fill vacant slots in
// source order without turning guesses into recorded position statistics.
export function teamOrder(
  players: ScoreRow[],
  side: ScoreRow["side"],
  subject?: ScoreRow,
  assigned?: Role,
) {
  const team = players.filter((p) => p.side === side);
  if (team.length !== roles.length) return team;
  const slots = roles.map((lane) => {
    if (subject?.side === side && assigned === lane) return subject;
    const matches = team.filter(
      (p) => (p === subject && assigned ? assigned : p.lane) === lane,
    );
    return matches.length === 1 ? matches[0] : undefined;
  });
  const remaining = team.filter((p) => !slots.includes(p));
  return slots.map((p) => p ?? remaining.shift()!);
}

export type Scoreboard = { players: ScoreRow[]; remake: boolean };
export const detailPath = "/__riftfolio/league/detail";
export interface RecentMatch extends RuneChoice {
  started: number;
  seconds: number;
  queue: number;
  champion: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  remake?: boolean;
  page?: number;
  sgpPage?: number;
  scoreboard?: Scoreboard;
  lane?: Role;
  items?: number[];
}

export const queueFilters = [
  { id: 0, label: "全部" },
  { id: 420, label: "单双排" },
  { id: 440, label: "灵活组排" },
] as const;
export type QueueFilter = (typeof queueFilters)[number]["id"];

export function matchWindow(
  games: RecentMatch[],
  limit: HistoryLimit,
  queue: QueueFilter,
) {
  const recent = games.slice(0, limit);
  return {
    sample: recent.length,
    games: queue === 0 ? recent : recent.filter((g) => g.queue === queue),
  };
}

// The unfiltered window is evidence of visible matches, never proof of a
// player's login activity. Use a consistent calendar day for CN and mobile.
const dayMs = 86_400_000;
const chinaDay = (time: number) => Math.floor((time + 8 * 3600_000) / dayMs);
const dateLabel = (day: number) =>
  new Date(day * dayMs).toISOString().slice(0, 10);
export function historyRange(games: RecentMatch[], now: number) {
  const dates = games
    .filter(
      (g) =>
        !isPracticeGame(g) &&
        Number.isSafeInteger(g.started) &&
        g.started >= Date.UTC(2009, 0, 1) &&
        g.started <= now,
    )
    .map((g) => chinaDay(g.started));
  if (!dates.length) return;
  const newest = Math.max(...dates),
    oldest = Math.min(...dates);
  const days = chinaDay(now) - newest;
  return {
    latest: dateLabel(newest),
    earliest: dateLabel(oldest),
    days,
    relative: days === 0 ? "今天" : days === 1 ? "昨天" : days + " 天前",
  };
}

export function historyStats(games: RecentMatch[]) {
  let kills = 0,
    deaths = 0,
    wins = 0,
    remakes = 0;
  const lanes = new Map<Role, number>();
  for (const g of games) {
    if (g.remake) {
      remakes++;
      continue;
    }
    if (g.win) wins++;
    kills += g.kills;
    deaths += g.deaths;
    if (g.lane) lanes.set(g.lane, (lanes.get(g.lane) ?? 0) + 1);
  }
  const played = games.length - remakes;
  return {
    wins,
    losses: played - wins,
    remakes,
    rate: played ? Math.round((wins * 100) / played) + "%" : "—",
    kd: deaths ? (kills / deaths).toFixed(2) : kills ? "∞" : "—",
    lanes: [...lanes].sort((a, b) => b[1] - a[1]).slice(0, 2),
  };
}

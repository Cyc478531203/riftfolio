import type { Role } from "./champions";
import championIds from "./championIds.json";
import type { RecentMatch } from "./history";
import { items } from "./games";

export const championByNumber: Record<number, string> = championIds;
const runeNames: Record<number, string> = {
  8005: "强攻",
  8008: "致命节奏",
  8021: "迅捷步法",
  8010: "征服者",
  8112: "电刑",
  8128: "黑暗收割",
  9923: "丛刃",
  8214: "召唤艾黎",
  8229: "奥术彗星",
  8230: "相位猛冲",
  8437: "不灭之握",
  8439: "余震",
  8465: "守护者",
  8351: "冰川增幅",
  8360: "启封的秘籍",
  8369: "先攻",
};
function frequency(
  rows: number[][],
  names: Record<number, string>,
  fallback: string,
) {
  const counts = new Map<number, number>();
  for (const row of rows) {
    for (const id of new Set(row)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({
      id,
      name: names[id] ?? fallback + " #" + id,
      count,
    }));
}
export function summarizePreferences(
  games: RecentMatch[],
  champion: string,
  lane: Role,
) {
  const sample = games.filter(
    (g) => championByNumber[g.champion] === champion && g.lane === lane,
  );
  return {
    games: sample.length,
    runes: frequency(
      sample.map((g) => (g.keystone ? [g.keystone] : [])),
      runeNames,
      "符文",
    ),
    items: frequency(
      sample.map((g) => g.items ?? []),
      items,
      "装备",
    ),
  };
}

export type NoteKey = { champion: string; lane: Role; opponent: string };
export type Preference = NoteKey & {
  rune: string;
  build: string;
  notes: string;
  updated: number;
};
export function noteKey({ champion, lane, opponent }: NoteKey) {
  return [champion, lane, opponent].join("/");
}

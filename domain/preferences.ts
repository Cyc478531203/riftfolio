import type { Role } from "./champions";
import championIds from "./championIds.json";
import type { RecentMatch } from "./history";
import { primaryIcons } from "./runes";
import { items } from "./games";

export const championByNumber: Record<number, string> = championIds;
const runeNames: Record<number, string> = Object.fromEntries(
  Object.entries(primaryIcons).map(([id, [name]]) => [id, name]),
);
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
    (g) =>
      !g.remake && championByNumber[g.champion] === champion && g.lane === lane,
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

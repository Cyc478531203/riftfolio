import { champions } from "./champions";
import type { Change } from "./patches";

// Accept both full article headings and short offline labels. A substring
// like 易 in a longer name or an item title must never count as a match.
export function patchChampion(change: Change) {
  if (!change.group.includes("英雄")) return undefined;
  const label = change.name.replace(/&middot;/gi, "·").trim();
  const last = label.split(/\s+/).at(-1);
  const joined = label.replace(/\s/g, "");
  return champions.find(
    (h) =>
      h.name === last ||
      h.name === label ||
      (h.title + h.name).replace(/\s/g, "") === joined,
  );
}

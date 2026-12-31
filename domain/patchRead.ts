import type { Change, Patch } from "./patches";
import { patchChampion } from "./patchChampion";

export function watchKey(c: Change) {
  const champ = patchChampion(c);
  return champ ? "watch:champion:" + champ.id : "watch:" + c.name;
}
export function follows(records: Record<string, string>, c: Change) {
  const champ = patchChampion(c);
  return (
    (records[watchKey(c)] ??
      records["watch:" + c.name] ??
      (champ &&
        (records["watch:" + champ.name] ??
          records["watch:" + champ.title + " " + champ.name]))) === "1"
  );
}

export type Receipt = {
  latest: string;
  entries: Record<
    string,
    { content: string; unread: boolean; favorite: boolean }
  >;
};

// A fresh installation starts with the current feed as its baseline. A check
// timestamp or a change in article ordering alone must never create a badge.
export function reconcile(
  previous: Receipt | null,
  patches: Patch[],
  records: Record<string, string>,
  reading: boolean,
  favoritesVersion = "",
): Receipt {
  const entries: Receipt["entries"] = {};
  for (const patch of patches) {
    for (const c of patch.changes) {
      const key = patch.version + "/" + c.group + "/" + watchKey(c);
      const old = previous?.entries[key];
      const content = JSON.stringify(c.details);
      const changed =
        !!previous &&
        (old ? old.content !== content : patch.date >= previous.latest);
      entries[key] = {
        content,
        unread: !reading && (changed || !!old?.unread),
        favorite:
          patch.version !== favoritesVersion &&
          follows(records, c) &&
          (changed || !!old?.favorite),
      };
    }
  }
  return { latest: patches[0].date, entries };
}

export function badges(receipt: Receipt, patches: Patch[]) {
  const entries = Object.entries(receipt.entries);
  const favorites = patches
    .filter((p) =>
      entries.some(
        ([key, item]) => item.favorite && key.startsWith(p.version + "/"),
      ),
    )
    .map((p) => p.version);
  return { unread: entries.some(([, item]) => item.unread), favorites };
}

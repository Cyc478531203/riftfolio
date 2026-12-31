import { useEffect, useState } from "react";
import { badges, reconcile, type Receipt } from "@/domain/patchRead";
import type { Patch } from "@/domain/patches";

export function usePatchRead(
  owner: string,
  ready: boolean,
  patches: Patch[],
  records: Record<string, string>,
  reading: boolean,
) {
  const [dots, setDots] = useState<{ unread: boolean; favorites: string[] }>({
    unread: false,
    favorites: [],
  });
  const [favoritesVersion, setFavoritesVersion] = useState("");
  useEffect(() => {
    if (!ready || !patches.length) return;
    const key = "rift-patch-read:v1:" + owner;
    function sync() {
      let receipt: Receipt | null = null;
      try {
        const stored = JSON.parse(localStorage.getItem(key) || "null");
        if (stored?.entries && typeof stored.latest === "string")
          receipt = stored;
      } catch {
        /* Storage may be disabled. */
      }
      if (receipt && receipt.latest > patches[0].date) return;
      const next = reconcile(
        receipt,
        patches,
        records,
        reading,
        reading ? favoritesVersion : "",
      );
      setDots(badges(next, patches));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Optional read receipt. */
      }
    }
    const task = setTimeout(sync, 0);
    const changed = (e: StorageEvent) => {
      // An older tab must not overwrite another tab's newer article.
      if (e.key !== key || !e.newValue) return;
      try {
        const receipt = JSON.parse(e.newValue) as Receipt;
        setDots(badges(receipt, patches));
      } catch {
        /* Ignore invalid cross-tab values. */
      }
    };
    window.addEventListener("storage", changed);
    return () => {
      clearTimeout(task);
      window.removeEventListener("storage", changed);
    };
  }, [owner, ready, patches, records, reading, favoritesVersion]);
  return { ...dots, setFavoritesVersion };
}

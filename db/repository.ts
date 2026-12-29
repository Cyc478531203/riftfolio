import { desc, eq } from "drizzle-orm";
import type { Patch } from "@/domain/patches";
import { getDb } from "./index";
import { releases, records } from "./schema";

// Only public patch data and user-authored notes belong here. Session
// history from the local League client never enters the persistence layer.
export async function recentReleases() {
  return getDb()
    .select()
    .from(releases)
    .orderBy(desc(releases.checked))
    .limit(40);
}
export async function storeRelease(data: Patch, checked: number) {
  await getDb()
    .insert(releases)
    .values({ version: data.version, data, checked })
    .onConflictDoUpdate({
      target: releases.version,
      set: { data, checked },
    });
}
export async function recordsFor(owner: string) {
  return getDb()
    .select({ key: records.key, value: records.value })
    .from(records)
    .where(eq(records.owner, owner));
}
export async function storeRecord(
  owner: string,
  key: string,
  value: string,
  updated: number,
) {
  await getDb()
    .insert(records)
    .values({ owner, key, value, updated })
    .onConflictDoUpdate({
      target: [records.owner, records.key],
      set: { value, updated },
    });
}

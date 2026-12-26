import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { releases } from "@/db/schema";
import {
  headlines,
  newsUrl,
  parseArticle,
  snapshots,
  type Patch,
} from "@/domain/patches";

export const dynamic = "force-dynamic";

async function retrieve(url: string) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(6500),
    redirect: "manual",
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error("announcement unavailable " + response.status);
  return response;
}
export async function GET() {
  const db = getDb();
  const saved = await db
    .select()
    .from(releases)
    .orderBy(desc(releases.checked))
    .limit(40);
  const all = new Map(snapshots.map((p) => [p.version, p]));
  for (const row of saved) all.set(row.version, row.data);
  let checked = saved[0]?.checked || 0;
  let offline = false;
  if (Date.now() - checked >= 15 * 60000) {
    try {
      const issues = headlines(await (await retrieve(newsUrl)).text()).slice(
        0,
        4,
      );
      if (!issues.length) throw new Error("unrecognized list");
      const updates = await Promise.allSettled(
        issues.map(async (notice) => {
          const res = await retrieve(notice.url);
          const html = new TextDecoder("gb18030").decode(
            await res.arrayBuffer(),
          );
          const changes = parseArticle(html);
          if (!changes.length) throw new Error("no changes");
          return { ...notice, changes };
        }),
      );
      for (const result of updates) {
        if (result.status !== "fulfilled") {
          console.warn("公告解析失败", String(result.reason));
          continue;
        }
        const data: Patch = result.value;
        const stamp = Date.now();
        await db
          .insert(releases)
          .values({ version: data.version, data, checked: stamp })
          .onConflictDoUpdate({
            target: releases.version,
            set: { data, checked: stamp },
          });
        all.set(data.version, data);
        checked = stamp;
      }
      offline = updates[0]?.status !== "fulfilled";
    } catch (error) {
      console.warn("国服公告暂时不可用", String(error));
      offline = true;
    }
  }
  return Response.json(
    {
      patches: [...all.values()].sort((a, b) => b.date.localeCompare(a.date)),
      checked,
      offline,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

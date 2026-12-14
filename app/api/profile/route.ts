import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { matches } from "@/db/schema";
import { demoGames, players } from "@/domain/games";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const account = new URL(req.url).searchParams.get("id");
  const player = players.find((p) => p.id === account);
  if (!player)
    return Response.json({ error: "未找到演示玩家" }, { status: 404 });
  const db = getDb();
  const read = () =>
    db
      .select({ data: matches.data })
      .from(matches)
      .where(eq(matches.account, player.id));
  const existing = await read();
  const ids = new Set(existing.map((row) => row.data.id));
  const pending = demoGames(player).filter((m) => !ids.has(m.id));
  // Only the demo adapter generates fixtures. All reads come from the match store.
  for (let i = 0; i < pending.length; i += 30) {
    const values = pending
      .slice(i, i + 30)
      .map((data) => ({ account: player.id, matchId: data.id, data }));
    await db.insert(matches).values(values).onConflictDoNothing();
  }
  const rows = pending.length ? await read() : existing;
  return Response.json(
    { games: rows.map((row) => row.data), added: pending.length },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

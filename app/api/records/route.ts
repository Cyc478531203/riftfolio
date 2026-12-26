import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { records } from "@/db/schema";
import { getChatGPTUser } from "@/app/chatgpt-auth";

export const dynamic = "force-dynamic";
async function identity(request: Request) {
  const user = await getChatGPTUser();
  if (user) return "site:" + user.userId;
  const url = new URL(request.url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return null;
  const localId = request.headers.get("x-rift-device");
  return localId && /^[\da-f-]{36}$/i.test(localId) ? "local:" + localId : null;
}
export async function GET(req: Request) {
  const owner = await identity(req);
  if (!owner) return new Response(null, { status: 401 });
  const rows = await getDb()
    .select()
    .from(records)
    .where(eq(records.owner, owner));
  return Response.json(
    Object.fromEntries(rows.map((row) => [row.key, row.value])),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
const record = z.object({
  key: z.string().min(1).max(130),
  value: z.string().max(12000),
});
export async function POST(req: Request) {
  const owner = await identity(req);
  if (!owner) return new Response(null, { status: 401 });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const payload = record.safeParse(await req.json().catch(() => null));
  if (!payload.success) return new Response(null, { status: 400 });
  const { key, value } = payload.data;
  const updated = Date.now();
  await getDb()
    .insert(records)
    .values({ owner, key, value, updated })
    .onConflictDoUpdate({
      target: [records.owner, records.key],
      set: { value, updated },
    });
  return Response.json({ ok: true });
}

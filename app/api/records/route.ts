import { z } from "zod";
import { recordsFor, storeRecord } from "@/db/repository";
import { getChatGPTUser } from "@/app/chatgpt-auth";

export const dynamic = "force-dynamic";
declare const __RIFT_STANDALONE__: boolean;
async function identity(request: Request) {
  if (__RIFT_STANDALONE__) return null;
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
  const rows = await recordsFor(owner);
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
  await storeRecord(owner, key, value, updated);
  return Response.json({ ok: true });
}

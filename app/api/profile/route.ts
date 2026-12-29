export const dynamic = "force-dynamic";

// This public Worker has no proof of a current League login. Local history
// is served exclusively by the loopback adapter, never by a player ID query.
export function GET() {
  return Response.json(
    { error: "需要连接已登录的本机英雄联盟客户端" },
    { status: 401, headers: { "Cache-Control": "private, no-store" } },
  );
}

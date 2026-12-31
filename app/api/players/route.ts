import { env } from "cloudflare:workers";
import { configuredSources, handleSearch } from "@/lib/player-search";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(configuredSources(env), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  return handleSearch(request, env);
}

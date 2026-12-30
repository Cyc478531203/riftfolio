import { env } from "cloudflare:workers";
import { handleSearch } from "@/lib/player-search";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleSearch(request, env);
}

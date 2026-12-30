import {
  parseQuery,
  sameID,
  type Query,
  type SearchResponse,
} from "../../domain/lookup";
import { publicProfile, imageUrl } from "./profile";
import { recentMatches, withAccount, type LocalRead } from "./history";
import { sessionReader, riotRoot, readClient } from "./client";

// Only an exact Riot ID submitted by the user can start a lookup.
// A PUUID for subsequent reads must come from this client's own response.
async function publicGames(
  read: LocalRead,
  query: Query,
): Promise<SearchResponse> {
  const raw = await read(
    `/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(query.name)}&tagLine=${query.tag}`,
  );
  if (!raw) return { status: 404 };
  const alias = JSON.parse(raw.toString("utf8"));
  const id = alias?.puuid;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{20,128}$/.test(id))
    return { status: 502 };
  if (alias.privacy === "PRIVATE") return { status: 403 };
  let profile = alias;
  if (!profile.privacy || !publicProfile(profile)?.tag) {
    const details = await read(
      `/lol-summoner/v1/summoners-by-puuid-cached/${id}`,
    );
    if (!details) return { status: 502 };
    profile = JSON.parse(details.toString("utf8"));
    if (profile?.puuid !== id) return { status: 502 };
  }
  if (profile.privacy !== "PUBLIC") return { status: 403 };
  const player = publicProfile(profile);
  if (!player || !sameID(query, player)) return { status: 404 };
  const matches = await read(
    `/lol-match-history/v1/products/lol/${id}/matches?begIndex=0&endIndex=20`,
  );
  const games =
    matches && recentMatches(JSON.parse(matches.toString("utf8")), id);
  if (!games) return { status: 502 };
  if (player.profileIconId !== null) {
    player.avatar = imageUrl(
      await read(
        `/lol-game-data/assets/v1/profile-icons/${player.profileIconId}.jpg`,
      ).catch(() => null),
    );
  }
  return { status: 200, data: { player, games } };
}

export function createLookupReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
) {
  return async (expected: string, input: unknown): Promise<SearchResponse> => {
    const query = parseQuery(input);
    if (query?.region !== "local") return { status: 400 };
    return withAccount(
      (get) => publicGames(get, query),
      discover,
      root,
      read,
    )(expected);
  };
}

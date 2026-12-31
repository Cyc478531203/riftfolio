import type { MatchIndex, MatchSource } from "./matchIndex";
import {
  parseQuery,
  sameID,
  type Query,
  type SearchResponse,
} from "../../domain/lookup";
import type { HistoryLimit } from "../../domain/history";
import { publicProfile, imageUrl } from "./profile";
import { currentRanks, preferredRank } from "./rank";
import { readPages, withAccount, type LocalRead } from "./history";
import { sessionReader, riotRoot, readClient } from "./client";

// Only an exact Riot ID submitted by the user can start a lookup.
// A PUUID for subsequent reads must come from this client's own response.
export async function resolvePublic(
  read: LocalRead,
  query: Query,
): Promise<
  | {
      status: 200;
      id: string;
      player: NonNullable<ReturnType<typeof publicProfile>>;
    }
  | { status: 403 | 404 | 502 }
> {
  const raw = await read(
    `/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(query.name)}&tagLine=${query.tag}`,
  );
  if (!raw) return { status: 404 };
  const alias = JSON.parse(raw.toString("utf8"));
  const id = alias?.puuid;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{20,128}$/.test(id))
    return { status: 502 };
  if (alias.privacy === "PRIVATE" || alias.isAnonymous === true)
    return { status: 403 };
  let profile = alias;
  if (!profile.privacy || !publicProfile(profile)?.tag) {
    const details = await read(
      `/lol-summoner/v1/summoners-by-puuid-cached/${id}`,
    );
    if (!details) return { status: 502 };
    profile = JSON.parse(details.toString("utf8"));
    if (profile?.puuid !== id) return { status: 502 };
  }
  if (profile.privacy !== "PUBLIC" || profile.isAnonymous === true)
    return { status: 403 };
  const player = publicProfile(profile);
  if (!player || !sameID(query, player)) return { status: 404 };
  return { status: 200, id, player };
}

async function publicGames(
  read: LocalRead,
  query: Query,
  limit: HistoryLimit,
  owner: string,
  index?: MatchIndex,
): Promise<SearchResponse> {
  const result = await resolvePublic(read, query);
  if (result.status !== 200) return result;
  const { player, id } = result;
  // Fetch only after an exact ID match and confirmed public profile.
  // A missing icon or unavailable ranked queue must not hide match history.
  const [page, icon, ranked] = await Promise.all([
    readPages(read, limit, id, undefined, index?.(owner, id)),
    player.profileIconId !== null
      ? read(
          `/lol-game-data/assets/v1/profile-icons/${player.profileIconId}.jpg`,
        ).catch(() => null)
      : null,
    read(`/lol-ranked/v1/ranked-stats/${id}`).catch(() => null),
  ]);
  if (!page) return { status: 502 };
  player.avatar = imageUrl(icon);
  const ranks = currentRanks(ranked, id);
  if (ranks) {
    player.ranks = ranks;
    player.ranked = preferredRank(ranks);
  }
  return { status: 200, data: { player, ...page } };
}

export function createLookupReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
  source?: MatchSource,
) {
  return async (
    expected: string,
    input: unknown,
    limit: HistoryLimit = 20,
  ): Promise<SearchResponse> => {
    const query = parseQuery(input);
    if (query?.region !== "local") return { status: 400 };
    return withAccount(
      (get) => publicGames(get, query, limit, expected, source?.matches),
      discover,
      root,
      read,
    )(expected);
  };
}

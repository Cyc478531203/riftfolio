import type { LocalPlayer } from "./games";
import type { RecentMatch, LocalHistorySource } from "./history";

export const lookupPath = "/__riftfolio/league/lookup";
export const companionHost = "127.0.0.1";
export const companionPort = 17653;
export const companionURL = "http://" + companionHost + ":" + companionPort;
export const webOrigin = "https://riftfolio.cyc200624.workers.dev";
export const previewOrigin = "http://127.0.0.1:8787";

export const regions = {
  local: "本机所在区",
  cn: "国服",
  asia: "韩服 / 日服",
  sea: "东南亚 / 台服",
  americas: "美洲",
  europe: "欧洲",
};
export type Region = keyof typeof regions;
export type Query = { name: string; tag: string; region: Region };
export type Lookup = {
  player: LocalPlayer;
  games: RecentMatch[];
  partial?: boolean;
  source?: LocalHistorySource;
  more?: boolean;
};
export type SearchResponse =
  | { status: 200; data: Lookup }
  | { status: 400 | 401 | 403 | 404 | 429 | 502 | 503 };

export function parseQuery(value: unknown): Query | null {
  if (!value || typeof value !== "object") return null;
  const { name, tag, region } = value as Record<string, unknown>;
  if (
    typeof name !== "string" ||
    typeof tag !== "string" ||
    typeof region !== "string" ||
    !Object.hasOwn(regions, region)
  )
    return null;
  const clean = name.trim().normalize("NFC");
  const number = tag.trim().normalize("NFKC");
  if (
    !/^[\p{L}\p{M}\p{N} ]{1,24}$/u.test(clean) ||
    !/^[a-zA-Z0-9]{1,5}$/.test(number)
  )
    return null;
  return { name: clean, tag: number, region: region as Region };
}

export function sameID(
  a: Pick<Query, "name" | "tag">,
  b: Pick<Query, "name" | "tag">,
) {
  return (
    a.name.normalize("NFC").toLowerCase() ===
      b.name.normalize("NFC").toLowerCase() &&
    a.tag.toLowerCase() === b.tag.toLowerCase()
  );
}

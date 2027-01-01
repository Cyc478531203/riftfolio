import type { LocalRead } from "./history";

// Match-history requests stay on the signed-in Tencent shard. No host, player
// identifier or authorization value comes from the browser or a config URL.
const servers = new Map([
  ["hn1", "hn1-k8s"],
  ["hn10", "hn10-k8s"],
  ["bgp2", "bgp2-k8s"],
  ["tj100", "tj100"],
  ["tj101", "tj101"],
  ["nj100", "nj100"],
  ["gz100", "gz100"],
  ["cq100", "cq100"],
]);
const playerId = /^[a-zA-Z0-9_-]{20,128}$/;
export const pageSize = 20;
export const scanLimit = 300;
export class SgpDenied extends Error {}
type ReadPage = (offset: number) => Promise<unknown>;
export type OpenHistory = (
  get: LocalRead,
  viewer: string,
  target: string,
) => Promise<ReadPage | null>;

// Bound the decompressed response too. The summary includes all participants.
async function readJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Missing history");
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 12 * 1024 * 1024) throw Error("Oversize history");
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
}

// One short-lived client authorization for one read. Do not cache, log,
// persist or return the session. Redirects and alternate origins are forbidden.
export function sgpTransport(send: typeof fetch = fetch): OpenHistory {
  return async (get, viewer, target) => {
    if (!playerId.test(viewer) || !playerId.test(target)) return null;
    const raw = await get("/entitlements/v1/token");
    if (!raw) return null;
    const { subject, issuer, accessToken } = JSON.parse(raw.toString("utf8"));
    if (subject !== viewer) throw new SgpDenied();
    if (
      typeof issuer !== "string" ||
      typeof accessToken !== "string" ||
      !/^[\w.~-]{16,16384}$/.test(accessToken)
    )
      return null;
    const shard =
      /^https?:\/\/([a-z0-9]+)(?:-k8s)?-bcs-internal\.lol\.qq\.com(?::\d+)?\/?$/i
        .exec(issuer)?.[1]
        .toLowerCase();
    const server = shard && servers.get(shard);
    if (!server) return null;
    const base =
      "https://" +
      server +
      "-sgp.lol.qq.com:21019/match-history-query/v1/products/lol/player/" +
      target +
      "/SUMMARY";
    const budget = AbortSignal.timeout(14000);
    return async (offset) => {
      if (
        !Number.isInteger(offset) ||
        offset < 0 ||
        offset >= scanLimit ||
        offset % pageSize
      )
        throw Error("Invalid page");
      const response = await send(
        base + "?startIndex=" + offset + "&count=" + pageSize,
        {
          method: "GET",
          redirect: "error",
          credentials: "omit",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            Authorization: "Bearer " + accessToken,
            "User-Agent": "Riftfolio/0.2",
          },
          signal: AbortSignal.any([budget, AbortSignal.timeout(5000)]),
        },
      );
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        if (response.status === 403 || response.status === 401)
          throw new SgpDenied();
        throw Error("History unavailable");
      }
      return readJson(response);
    };
  };
}

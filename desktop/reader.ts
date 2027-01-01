import { z } from "zod";
import { profilePath, historyPath } from "../domain/identity";
import { lookupPath, webOrigin } from "../domain/lookup";
import { detailPath, isHistoryLimit } from "../domain/history";
import { createHistoryReader } from "../scripts/league/history";
import { createLookupReader } from "../scripts/league/lookup";
import { createDetailReader } from "../scripts/league/detail";
import { createLiveProfiles } from "../scripts/league/events";
import { sgpTransport } from "../scripts/league/sgpTransport";

const input = z
  .object({
    id: z.string().uuid(),
    path: z.enum([
      profilePath,
      historyPath,
      lookupPath,
      detailPath,
      "/api/patches",
    ]),
    headers: z
      .object({
        "X-Rift-Account": z
          .string()
          .regex(/^local-[a-f0-9]{24}$/)
          .optional(),
        "X-Rift-Count": z.enum(["20", "50", "100"]).optional(),
        "X-Rift-Search": z.string().max(1024).optional(),
      })
      .strict(),
  })
  .strict();

export function desktopReader(extended = false, live = createLiveProfiles()) {
  const source = {
    get matches() {
      return live.matches;
    },
    sgp: extended ? sgpTransport() : undefined,
  };
  const history = createHistoryReader(
    live.discover,
    undefined,
    undefined,
    live.assignedLane,
    source,
  );
  const lookup = createLookupReader(
    live.discover,
    undefined,
    undefined,
    source,
  );
  const detail = createDetailReader(
    live.discover,
    undefined,
    undefined,
    source,
  );

  async function request(raw: unknown) {
    const check = input.safeParse(raw);
    if (!check.success) return { status: 400 };
    const { id, path, headers } = check.data;
    try {
      if (path === profilePath)
        return { id, status: 200, data: await live.read() };
      if (path === "/api/patches") {
        // Same public patch feed as the website. No account information.
        const response = await fetch(webOrigin + "/api/patches", {
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return { id, status: 502 };
        return { id, status: 200, data: await response.json() };
      }
      const account = headers["X-Rift-Account"];
      const limit = Number(headers["X-Rift-Count"] ?? 20);
      if (!account || !isHistoryLimit(limit)) return { id, status: 401 };
      if (path === historyPath) {
        const { status, ...data } = await history(account, limit);
        return { id, status, data };
      }
      const value = headers["X-Rift-Search"];
      if (!value) return { id, status: 400 };
      let query: unknown;
      try {
        query = JSON.parse(decodeURIComponent(value));
      } catch {
        return { id, status: 400 };
      }
      const result =
        path === lookupPath
          ? await lookup(account, query, limit)
          : await detail(account, query);
      return result.status === 200
        ? { id, status: 200, data: result.data }
        : { id, status: result.status };
    } catch {
      return { id, status: 503 };
    }
  }
  return { request, subscribe: live.subscribe };
}

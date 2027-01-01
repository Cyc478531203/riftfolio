import type { IncomingMessage, ServerResponse } from "node:http";
import { recordProfileState } from "../logs/local";
import type { Plugin } from "vite";
import { lookupPath } from "../../domain/lookup";
import { detailPath, isHistoryLimit } from "../../domain/history";
import { sessionReader } from "./client";
import { createDetailReader } from "./detail";
import { createLookupReader } from "./lookup";
import { createHistoryReader } from "./history";
import { profilePath, historyPath, watchPath } from "../../domain/identity";
import { createLiveProfiles } from "./events";
import { sgpTransport } from "./sgpTransport";
import type { createProfileReader } from "./profile";

export function localOnly(req: IncomingMessage) {
  const { headers, socket } = req;
  const host = "127.0.0.1:" + socket.localPort;
  return (
    req.method === "GET" &&
    (req.url === profilePath ||
      req.url === watchPath ||
      req.url === historyPath ||
      req.url === detailPath ||
      req.url === lookupPath) &&
    headers.host === host &&
    socket.remoteAddress === "127.0.0.1" &&
    headers["x-riftfolio-local"] === "1" &&
    (!headers.origin || headers.origin === "http://" + host) &&
    (!headers["sec-fetch-site"] || headers["sec-fetch-site"] === "same-origin")
  );
}

export function localReads(
  read?: ReturnType<typeof createProfileReader>,
  history?: ReturnType<typeof createHistoryReader>,
  lookup?: ReturnType<typeof createLookupReader>,
  detail?: ReturnType<typeof createDetailReader>,
  live = createLiveProfiles(sessionReader(process.argv.includes("--open"))),
) {
  const source = {
    get matches() {
      return live.matches;
    },
    sgp: process.argv.includes("--sgp") ? sgpTransport() : undefined,
  };
  const games =
    history ??
    createHistoryReader(
      live.discover,
      undefined,
      undefined,
      live.assignedLane,
      source,
    );
  const search =
    lookup ?? createLookupReader(live.discover, undefined, undefined, source);
  const board =
    detail ?? createDetailReader(live.discover, undefined, undefined, source);
  return async (req: IncomingMessage, res: ServerResponse) => {
    if (req.url === watchPath) return live.watch(res);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (
      req.url === historyPath ||
      req.url === lookupPath ||
      req.url === detailPath
    ) {
      const expected = req.headers["x-rift-account"];
      if (
        typeof expected !== "string" ||
        !/^local-[0-9a-f]{24}$/.test(expected)
      ) {
        res.writeHead(401).end();
        return;
      }
      const limit = Number(req.headers["x-rift-count"] ?? 20);
      if (!isHistoryLimit(limit)) {
        res.writeHead(400).end();
        return;
      }
      if (req.url === lookupPath || req.url === detailPath) {
        const input = req.headers["x-rift-search"];
        let query: unknown;
        try {
          if (typeof input === "string" && input.length <= 1024)
            query = JSON.parse(decodeURIComponent(input));
        } catch {
          /* handled as invalid input */
        }
        const result =
          req.url === detailPath
            ? await board(expected, query)
            : await search(expected, query, limit);
        res
          .writeHead(result.status)
          .end(result.status === 200 ? JSON.stringify(result.data) : undefined);
        return;
      }
      const result = await games(expected, limit);
      if (result.status !== 200) {
        res.writeHead(result.status).end();
        return;
      }
      res.end(
        JSON.stringify({
          games: result.games,
          partial: result.partial,
          source: result.source,
        }),
      );
      return;
    }
    const result = await (read ?? live.read)();
    recordProfileState(res, result.state);
    res.end(JSON.stringify(result));
  };
}

export function profileMiddleware(...sources: Parameters<typeof localReads>) {
  const serve = localReads(...sources);
  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    if (!req.url?.startsWith("/__riftfolio/league/")) return next();
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!localOnly(req)) {
      res.writeHead(403).end();
      return;
    }
    await serve(req, res);
  };
}

export function leaguePlugin(): Plugin {
  return {
    name: "riftfolio-local-profile",
    apply: "serve",
    enforce: "pre",
    configureServer(server) {
      if (server.config.server.host !== "127.0.0.1")
        throw Error("League preview requires the loopback host.");
      server.middlewares.use(profileMiddleware());
    },
  };
}

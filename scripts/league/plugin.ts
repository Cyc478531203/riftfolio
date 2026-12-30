import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { createHistoryReader } from "./history";
import { profilePath, historyPath } from "../../domain/identity";
import { createProfileReader } from "./profile";

export function localOnly(req: IncomingMessage) {
  const { headers, socket } = req;
  const host = "127.0.0.1:" + socket.localPort;
  return (
    req.method === "GET" &&
    (req.url === profilePath || req.url === historyPath) &&
    headers.host === host &&
    socket.remoteAddress === "127.0.0.1" &&
    headers["x-riftfolio-local"] === "1" &&
    (!headers.origin || headers.origin === "http://" + host) &&
    (!headers["sec-fetch-site"] || headers["sec-fetch-site"] === "same-origin")
  );
}

export function profileMiddleware(
  read = createProfileReader(),
  history = createHistoryReader(),
) {
  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    if (!req.url?.startsWith(profilePath) && !req.url?.startsWith(historyPath))
      return next();
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!localOnly(req)) {
      res.writeHead(403).end();
      return;
    }
    if (req.url === historyPath) {
      const expected = req.headers["x-rift-account"];
      if (
        typeof expected !== "string" ||
        !/^local-[0-9a-f]{24}$/.test(expected)
      ) {
        res.writeHead(401).end();
        return;
      }
      const result = await history(expected);
      if (result.status !== 200) {
        res.writeHead(result.status).end();
        return;
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ games: result.games }));
      return;
    }
    const result = await read();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(result));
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

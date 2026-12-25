import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { profilePath } from "../../domain/identity";
import { createProfileReader } from "./profile";

export function localOnly(req: IncomingMessage) {
  const { headers, socket } = req;
  const host = "127.0.0.1:" + socket.localPort;
  return (
    req.method === "GET" &&
    req.url === profilePath &&
    headers.host === host &&
    socket.remoteAddress === "127.0.0.1" &&
    headers["x-riftfolio-local"] === "1" &&
    (!headers.origin || headers.origin === "http://" + host) &&
    (!headers["sec-fetch-site"] || headers["sec-fetch-site"] === "same-origin")
  );
}

export function profileMiddleware(read = createProfileReader()) {
  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    if (!req.url?.startsWith(profilePath)) return next();
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!localOnly(req)) {
      res.writeHead(403).end();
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

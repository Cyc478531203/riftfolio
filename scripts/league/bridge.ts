import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { detailPath } from "../../domain/history";
import {
  historyPath,
  profilePath,
  watchPath,
  pairPath,
} from "../../domain/identity";
import {
  lookupPath,
  previewOrigin,
  webOrigin,
  companionHost,
} from "../../domain/lookup";
import { localReads } from "./plugin";

const allowedHeaders = [
  "x-riftfolio-local",
  "x-rift-link",
  "x-rift-account",
  "x-rift-search",
  "x-rift-count",
];
export function bridge(
  code: string,
  preview: boolean,
  serve = localReads(),
  launchTicket?: string,
) {
  const expires = Date.now() + 60000;
  let ticket = launchTicket ? Buffer.from(launchTicket) : undefined;
  const origin = preview ? previewOrigin : webOrigin;
  const secret = Buffer.from(code);
  let pending = 0;
  let started = Date.now(),
    requests = 0;
  return createServer(
    { headersTimeout: 5000, requestTimeout: 10000 },
    async (req, res) => {
      const { headers, socket } = req;
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Origin");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (
        headers.host !== companionHost + ":" + socket.localPort ||
        socket.remoteAddress !== companionHost ||
        headers.origin !== origin ||
        ![
          profilePath,
          historyPath,
          lookupPath,
          detailPath,
          watchPath,
          pairPath,
        ].includes(req.url || "")
      ) {
        res.writeHead(403).end();
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      if (req.method === "OPTIONS") {
        const requested = String(
          headers["access-control-request-headers"] || "",
        )
          .toLowerCase()
          .split(",")
          .map((h) => h.trim());
        if (
          headers["access-control-request-method"] !== "GET" ||
          !requested.includes("x-rift-link") ||
          !requested.every((h) => allowedHeaders.includes(h))
        ) {
          res.writeHead(403).end();
          return;
        }
        res.setHeader("Access-Control-Allow-Methods", "GET");
        res.setHeader(
          "Access-Control-Allow-Headers",
          allowedHeaders.join(", "),
        );
        if (headers["access-control-request-private-network"] === "true")
          res.setHeader("Access-Control-Allow-Private-Network", "true");
        res.writeHead(204).end();
        return;
      }
      if (Date.now() - started >= 60000) {
        started = Date.now();
        requests = 0;
      }
      if (++requests > 120 || pending >= 4) {
        res.writeHead(429).end();
        return;
      }
      const sent = Buffer.from(String(headers["x-rift-link"] || ""));
      const pairing = req.url === pairPath;
      const expected = pairing
        ? Date.now() < expires
          ? ticket
          : undefined
        : secret;
      if (
        req.method !== "GET" ||
        headers["x-riftfolio-local"] !== "1" ||
        !expected ||
        sent.length !== expected.length ||
        !timingSafeEqual(expected, sent)
      ) {
        res.writeHead(403).end();
        return;
      }
      if (pairing) {
        ticket = undefined;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ link: code }));
        return;
      }
      pending++;
      try {
        await serve(req, res);
      } catch {
        if (!res.headersSent) res.writeHead(503);
        res.end();
      } finally {
        pending--;
      }
    },
  );
}

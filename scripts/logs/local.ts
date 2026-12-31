import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type { ClientStatus } from "../../domain/identity";
import {
  logEntry,
  localRoute,
  webRoute,
  type LogEntry,
} from "../../lib/runtime-log";

type Service = "app" | "companion";
export const logDir = join(process.cwd(), "logs");
const profileStates = new WeakMap<ServerResponse, ClientStatus["state"]>();
export function recordProfileState(
  res: ServerResponse,
  state: ClientStatus["state"],
) {
  profileStates.set(res, state);
}

// One current and one previous file per process type. Low-volume, local only.
// Synchronous writes complete before a helper window can be closed.
export function fileWriter(
  service: Service,
  dir = logDir,
  limit = 2 * 1024 * 1024,
) {
  const file = join(dir, service + ".jsonl");
  let warned = false;
  return (entry: LogEntry) => {
    try {
      const line = JSON.stringify(entry) + "\n";
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const size = statSync(file, { throwIfNoEntry: false })?.size;
      if (size && size + Buffer.byteLength(line) > limit)
        renameSync(file, file + ".1");
      appendFileSync(file, line, { encoding: "utf8", mode: 0o600 });
      warned = false;
    } catch {
      if (!warned)
        console.warn("折跃日志写入失败，请检查 logs 目录权限及磁盘空间。");
      warned = true;
    }
  };
}

export function localLogger(service: Service, write = fileWriter(service)) {
  let lastState: ClientStatus["state"] | undefined;
  let lastDenied = 0;
  function observe(req: IncomingMessage, res: ServerResponse) {
    const local = localRoute(req.url || "");
    const event =
      local ??
      (service === "app"
        ? webRoute((req.url || "").split("?", 1)[0])
        : "access");
    if (!event) return;
    const start = Date.now();
    res.once("close", () => {
      const status = res.statusCode;
      const outcome = res.writableFinished ? profileStates.get(res) : "aborted";
      if (req.method === "OPTIONS" && status === 204) return;
      // Closing a tab normally aborts its long-lived notification stream.
      if (event === "league.watch" && status === 200) return;
      if (
        event === "league.profile" &&
        status === 200 &&
        outcome &&
        outcome !== "aborted"
      ) {
        if (lastState === outcome) return;
        lastState = outcome;
      }
      // Avoid flooding disk on failed pairing or a rejected origin.
      if (service === "companion" && (status === 403 || status === 429)) {
        if (start - lastDenied < 5000) return;
        lastDenied = start;
      }
      write(
        logEntry(service, event, {
          status,
          method: req.method,
          elapsedMs: Date.now() - start,
          outcome,
        }),
      );
    });
  }
  return {
    observe,
    lifecycle: (outcome: "started" | "stopped" | "listen_failed") =>
      write(logEntry(service, "service", { outcome })),
  };
}

export function runtimeLogPlugin(): Plugin {
  return {
    name: "riftfolio-runtime-log",
    apply: "serve",
    enforce: "pre",
    configureServer(server) {
      const log = localLogger("app");
      server.httpServer?.once("listening", () => log.lifecycle("started"));
      server.httpServer?.once("close", () => log.lifecycle("stopped"));
      server.middlewares.use((req, res, next) => {
        log.observe(req, res);
        next();
      });
    },
  };
}

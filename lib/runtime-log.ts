import {
  historyPath,
  profilePath,
  watchPath,
  pairPath,
  type ClientStatus,
} from "../domain/identity";
import { detailPath } from "../domain/history";
import { lookupPath } from "../domain/lookup";

// Never derive log labels from user-provided strings. Unknown paths are dropped.
export function webRoute(path: string) {
  switch (path) {
    case "/":
    case "/api/players":
    case "/api/patches":
    case "/api/records":
    case "/api/profile":
      return path;
    default:
      return null;
  }
}
export function localRoute(path: string) {
  switch (path) {
    case pairPath:
      return "league.pair";
    case watchPath:
      return "league.watch";
    case detailPath:
      return "league.detail";
    case historyPath:
      return "league.history";
    case profilePath:
      return "league.profile";
    case lookupPath:
      return "league.lookup";
    default:
      return null;
  }
}
type Service = "worker" | "app" | "companion";
type Event =
  | NonNullable<ReturnType<typeof webRoute | typeof localRoute>>
  | "service"
  | "access";
type Outcome =
  | ClientStatus["state"]
  | "started"
  | "stopped"
  | "listen_failed"
  | "aborted"
  | "patch_fallback"
  | "patch_partial"
  | "exception";
function statusReason(status: number | undefined, event: Event) {
  if (status === 503 && event === "/api/players")
    return "provider_not_configured";
  if (status === 502) return "upstream_failed";
  if (status === 503 && event.startsWith("league."))
    return "client_unavailable";
  if (!status || status < 400) return "ok";
  if (status >= 500) return "server_error";
  if (status === 429) return "rate_limited";
  if (status === 403) return "forbidden";
  if (status === 401) return "login_required";
  if (status === 404) return "not_found";
  return "invalid_request";
}

export function logEntry(
  service: Service,
  event: Event,
  details: {
    status?: number;
    elapsedMs?: number;
    outcome?: Outcome;
    method?: string;
  } = {},
) {
  const { status, elapsedMs, outcome, method } = details;
  const reason = outcome ?? statusReason(status, event);
  const level =
    (status && status >= 500) ||
    reason === "exception" ||
    reason === "listen_failed"
      ? "error"
      : (status && status >= 400) ||
          [
            "unavailable",
            "permissions",
            "noSession",
            "multiple",
            "certificate",
            "aborted",
            "patch_fallback",
            "patch_partial",
          ].includes(reason)
        ? "warn"
        : "info";
  return {
    timestamp: new Date().toISOString(),
    app: "riftfolio",
    service,
    level,
    event,
    ...(method
      ? {
          method:
            method === "GET" || method === "POST" || method === "OPTIONS"
              ? method
              : "OTHER",
        }
      : {}),
    status,
    elapsedMs:
      elapsedMs === undefined ? undefined : Math.max(0, Math.round(elapsedMs)),
    reason,
  };
}
export type LogEntry = ReturnType<typeof logEntry>;

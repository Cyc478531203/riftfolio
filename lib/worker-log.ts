import { AsyncLocalStorage } from "node:async_hooks";
import { logEntry, webRoute, type LogEntry } from "./runtime-log";

type PatchStatus = "patch_fallback" | "patch_partial";
const context = new AsyncLocalStorage<{ outcome?: PatchStatus }>();

export function reportPatchIssue(issue: PatchStatus) {
  const current = context.getStore();
  if (current && current.outcome !== "patch_fallback") current.outcome = issue;
}

function print(entry: LogEntry) {
  if (entry.level === "error") console.error(entry);
  else if (entry.level === "warn") console.warn(entry);
  else console.log(entry);
}

export async function logWorkerRequest(
  request: Request,
  run: () => Response | Promise<Response>,
  write = print,
) {
  const event = webRoute(new URL(request.url).pathname);
  if (!event) return run();
  const started = Date.now();
  const state: { outcome?: PatchStatus } = {};
  let status = 500;
  let failed = true;
  try {
    const response = await context.run(state, run);
    status = response.status;
    failed = false;
    return response;
  } finally {
    write(
      logEntry("worker", event, {
        status,
        method: request.method,
        elapsedMs: Date.now() - started,
        outcome: failed ? "exception" : state.outcome,
      }),
    );
  }
}

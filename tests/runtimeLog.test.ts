import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { logEntry, type LogEntry } from "../lib/runtime-log";
import { logWorkerRequest, reportPatchIssue } from "../lib/worker-log";
import {
  localLogger,
  recordProfileState,
  fileWriter,
} from "../scripts/logs/local";
import { profilePath, historyPath } from "../domain/identity";
import { lookupPath } from "../domain/lookup";

test("request logs expose no query, payload, headers or arbitrary paths", async () => {
  const rows: LogEntry[] = [];
  const body = "sensitive-data";
  const request = new Request(
    "https://example.test/api/players?secret=" + body,
    { method: "POST", headers: { Authorization: body }, body },
  );
  const response = new Response("private-result", { status: 503 });
  const write = (row: LogEntry) => rows.push(row);
  assert.equal(
    await logWorkerRequest(request, () => response, write),
    response,
  );
  assert.equal(await request.text(), body);
  assert.equal(await response.text(), "private-result");
  await logWorkerRequest(
    new Request("https://example.test/" + body),
    () => new Response(),
    write,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].event, "/api/players");
  assert.equal(rows[0].reason, "provider_not_configured");
  assert.equal(rows[0].level, "error");
  assert.equal(rows[0].status, 503);
  assert.ok(typeof rows[0].elapsedMs === "number");
  assert.doesNotMatch(
    JSON.stringify(rows),
    /private-result|sensitive-data|secret|Authorization/,
  );
});

test("exceptions pass through unchanged and their text is excluded from runtime events", async () => {
  const rows: LogEntry[] = [];
  const error = new Error("secret-provider-trace");
  await assert.rejects(
    logWorkerRequest(
      new Request("https://example.test/api/records"),
      async () => {
        throw error;
      },
      (row) => rows.push(row),
    ),
    error,
  );
  assert.equal(rows[0].reason, "exception");
  assert.equal(rows[0].status, 500);
  assert.doesNotMatch(JSON.stringify(rows), /secret-provider-trace/);
});

test("degraded patch results remain isolated per concurrent request", async () => {
  const rows: LogEntry[] = [];
  await Promise.all(
    ["patch_partial", "patch_fallback", null].map((outcome) =>
      logWorkerRequest(
        new Request("https://example.test/api/patches"),
        async () => {
          if (outcome === "patch_partial" || outcome === "patch_fallback")
            reportPatchIssue(outcome);
          await new Promise((resolve) => setTimeout(resolve, 5));
          return new Response();
        },
        (row) => rows.push(row),
      ),
    ),
  );
  assert.deepEqual(rows.map((r) => r.reason).sort(), [
    "ok",
    "patch_fallback",
    "patch_partial",
  ]);
  assert.equal(rows.filter((r) => r.level === "warn").length, 2);
});

test("local logging deduplicates polls and never serializes the login or pairing code", () => {
  const rows: LogEntry[] = [];
  const log = localLogger("companion", (row) => rows.push(row));
  function request(
    url: string,
    status: number,
    state?: "connected" | "offline",
  ) {
    const req = {
      url,
      method: "GET",
      headers: {
        "x-rift-link": "credential",
        "x-rift-account": "private-id",
        "x-rift-search": "private-name",
      },
    } as unknown as IncomingMessage;
    const res = Object.assign(new EventEmitter(), {
      statusCode: status,
      writableFinished: true,
    }) as unknown as ServerResponse;
    log.observe(req, res);
    if (state) recordProfileState(res, state);
    res.emit("close");
  }
  request(profilePath, 200, "offline");
  request(profilePath, 200, "offline");
  request(profilePath, 200, "connected");
  request(profilePath, 200, "connected");
  request(historyPath, 200);
  request(lookupPath, 403);
  request("private-name", 403);
  request(profilePath, 200, "offline");
  assert.deepEqual(
    rows.map((r) => r.reason),
    ["offline", "connected", "ok", "forbidden", "offline"],
  );
  assert.doesNotMatch(JSON.stringify(rows), /private|credential|x-rift/);
});

test("per-service file rotation keeps only the two latest segments", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "riftfolio-log-test-"));
  t.after(() => {
    for (const file of ["app.jsonl", "app.jsonl.1"])
      unlinkSync(join(dir, file));
    rmdirSync(dir);
  });
  const write = fileWriter("app", dir, 1);
  for (const status of [200, 401, 429])
    write(logEntry("app", "/api/records", { status }));
  assert.deepEqual(readdirSync(dir).sort(), ["app.jsonl", "app.jsonl.1"]);
  const read = (file: string) =>
    JSON.parse(readFileSync(join(dir, file), "utf8"));
  assert.equal(read("app.jsonl").status, 429);
  assert.equal(read("app.jsonl.1").status, 401);
});

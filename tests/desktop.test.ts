import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { desktopReader } from "../desktop/reader";
import { historyPath, profilePath } from "../domain/identity";
import { lookupPath } from "../domain/lookup";
import { detailPath } from "../domain/history";
import { createLiveProfiles } from "../scripts/league/events";

const id = randomUUID();
const account = { "X-Rift-Account": "local-" + "f".repeat(24) };
const search = {
  "X-Rift-Search": encodeURIComponent(
    JSON.stringify({ name: "示例", tag: "00001", region: "local" }),
  ),
};

test("desktop observes login locally but refuses match reads until the game authenticates", async () => {
  const reader = desktopReader(
    false,
    createLiveProfiles(async () => null),
  );
  const events: string[] = [];
  const stop = reader.subscribe((event) => events.push(event));
  assert.ok(events.includes("refresh"));
  assert.deepEqual(
    await reader.request({ id, path: profilePath, headers: {} }),
    { id, status: 200, data: { state: "offline" } },
  );
  for (const path of [historyPath, lookupPath, detailPath]) {
    assert.equal((await reader.request({ id, path, headers: {} })).status, 401);
  }
  assert.equal(
    (await reader.request({ id, path: historyPath, headers: account })).status,
    401,
  );
  assert.equal(
    (
      await reader.request({
        id,
        path: lookupPath,
        headers: { ...account, ...search },
      })
    ).status,
    401,
  );
  stop();
});

test("desktop rejects web search, arbitrary URLs and unsupported requests before contacting the client", async () => {
  let discovery = 0;
  const reader = desktopReader(
    false,
    createLiveProfiles(async () => {
      discovery++;
      return null;
    }),
  );
  for (const path of [
    "/api/players",
    "https://example.invalid",
    "/__riftfolio/league/pair",
    "/__riftfolio/league/watch",
  ]) {
    assert.equal((await reader.request({ id, path, headers: {} })).status, 400);
  }
  for (const headers of [
    { "X-Rift-Link": "invalid" },
    { "X-Rift-Count": "150" },
    { "X-Rift-Account": "guest" },
  ]) {
    assert.equal(
      (await reader.request({ id, path: historyPath, headers })).status,
      400,
    );
  }
  for (const value of [
    "%",
    JSON.stringify({ name: "示例", tag: "00001", region: "cn" }),
  ]) {
    assert.equal(
      (
        await reader.request({
          id,
          path: lookupPath,
          headers: { ...account, "X-Rift-Search": value },
        })
      ).status,
      400,
    );
  }
  assert.equal(discovery, 0);
});

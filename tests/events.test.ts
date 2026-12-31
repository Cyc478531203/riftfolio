import { EventEmitter, once } from "node:events";
import type { ServerResponse } from "node:http";
import assert from "node:assert/strict";
import test from "node:test";
import type WebSocket from "ws";
import { signalFor, createLiveProfiles } from "../scripts/league/events";
import { bridge } from "../scripts/league/bridge";
import { watchSignals } from "../app/clientEvents";
import { sessionReader } from "../scripts/league/client";
import { createProfileReader } from "../scripts/league/profile";
import { configuredSources } from "../lib/player-search";
import { pairPath, watchPath, profilePath } from "../domain/identity";
import { previewOrigin, webOrigin } from "../domain/lookup";

const current = "/lol-summoner/v1/current-summoner";
function event(uri = current, type = "Update") {
  return JSON.stringify([
    8,
    "OnJsonApiEvent" + uri.replaceAll("/", "_"),
    { uri, eventType: type, data: { puuid: "private" } },
  ]);
}

test("only known login, summoner, and phase events wake the browser", () => {
  assert.equal(signalFor(event()), "refresh");
  assert.equal(signalFor(event(current, "Delete")), "reset");
  assert.equal(signalFor(event("/lol-login/v1/session", "Delete")), "reset");
  assert.equal(signalFor(event("/lol-gameflow/v1/gameflow-phase")), "refresh");
  for (const raw of [
    "invalid",
    event("/lol-chat/v1/messages"),
    "{}",
    JSON.stringify([8, "other", { uri: current }]),
  ])
    assert.equal(signalFor(raw), undefined);
});
test("a login boundary invalidates a pending read, including a same-account login, without relaying event data", async (t) => {
  const socket = Object.assign(new EventEmitter(), {
    readyState: 1,
    terminated: false,
    send: (data: string) => topics.push(JSON.parse(data)[1]),
    terminate() {
      this.terminated = true;
    },
  });
  const topics: string[] = [];
  const lines: string[] = [];
  const res = Object.assign(new EventEmitter(), {
    write: (line: string) => lines.push(line),
    setHeader: () => {},
  });
  const block = Promise.withResolvers<void>();
  let delayed = false;
  let discoveries = 0;
  const manager = createLiveProfiles(
    async () => {
      discoveries++;
      return { port: 3000, password: "fake-session" };
    },
    async () => "test",
    () => socket as unknown as WebSocket,
    (find, root) =>
      createProfileReader(find, root, async (_s, _ca, path) => {
        if (path !== current) return null;
        if (delayed) await block.promise;
        return Buffer.from(
          JSON.stringify({
            gameName: "test",
            tagLine: "007",
            puuid: "private",
          }),
        );
      }),
  );
  manager.watch(res as unknown as ServerResponse);
  t.after(() => {
    res.emit("close");
  });
  const first = await manager.read();
  assert.ok(first.state === "connected");
  socket.emit("open");
  assert.equal(topics.length, 3);
  assert.ok(!topics.includes("OnJsonApiEvent"));
  assert.equal(lines.at(-1), "live\n");
  await manager.discover();
  await manager.discover();
  assert.equal(discoveries, 1);
  delayed = true;
  const earlierIndex = manager.matches;
  const stale = manager.read();
  socket.emit("message", Buffer.from(event(current, "Delete")));
  assert.equal(lines.at(-1), "reset\n");
  assert.notEqual(manager.matches, earlierIndex);
  block.resolve();
  assert.deepEqual(await stale, { state: "waiting" });
  const next = await manager.read();
  assert.ok(next.state === "connected");
  assert.notEqual(next.epoch, first.epoch);
  assert.equal(next.player.id, first.player.id);
  socket.emit("message", Buffer.from(event()));
  await new Promise((r) => setTimeout(r, 130));
  assert.equal(lines.at(-1), "refresh\n");
  assert.doesNotMatch(lines.join(""), /private|fake-session|007/);
  res.emit("close");
  assert.ok(socket.terminated);
  await manager.discover();
  assert.equal(discoveries, 2);
});
test("watch decoder accepts split lines and discards unknown payloads", async () => {
  const output: string[] = [];
  const body = new ReadableStream({
    start(ctrl) {
      for (const chunk of [
        "li",
        "ve\n\nr",
        "eset\nunknown\nrefresh\nfallback\n",
      ])
        ctrl.enqueue(new TextEncoder().encode(chunk));
      ctrl.close();
    },
  });
  await watchSignals(
    async () =>
      new Response(body, { headers: { "content-type": "text/plain" } }),
    new AbortController().signal,
    (x) => output.push(x),
  );
  assert.deepEqual(output, ["live", "reset", "refresh", "fallback"]);
});
test("single-use browser launch and event stream use separate, origin-bound authorization", async (t) => {
  const code = "f".repeat(16),
    ticket = "a".repeat(32);
  const server = bridge(code, true, undefined, ticket);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const get = (route: string, key: string, origin = previewOrigin) =>
    fetch("http://127.0.0.1:" + address.port + route, {
      headers: { origin, "x-rift-link": key, "x-riftfolio-local": "1" },
    });
  assert.equal((await get(pairPath, ticket, webOrigin)).status, 403);
  assert.equal((await get(profilePath, ticket)).status, 403);
  assert.equal((await get(watchPath, ticket)).status, 403);
  assert.equal((await get(pairPath, code)).status, 403);
  const first = await get(pairPath, ticket);
  assert.deepEqual(await first.json(), { link: code });
  assert.match(first.headers.get("cache-control")!, /no-store/);
  assert.equal((await get(pairPath, ticket)).status, 403);
  assert.equal((await get(watchPath, code, webOrigin)).status, 403);
  const feed = await get(watchPath, code);
  assert.equal(feed.status, 200);
  const reader = feed.body!.getReader();
  assert.match(
    new TextDecoder().decode((await reader.read()).value),
    /^fallback/,
  );
  await reader.cancel();
});
test("online search availability reveals flags only", () => {
  assert.deepEqual(
    configuredSources({
      RIOT_API_KEY: "not-public",
      CN_MATCH_URL: "https://example.test",
    }),
    { cn: false, riot: true },
  );
  assert.deepEqual(
    configuredSources({
      CN_MATCH_URL: "https://example.test",
      CN_MATCH_TOKEN: "hidden",
    }),
    { cn: true, riot: false },
  );
});
test("simultaneous local requests share discovery, including renewal before the 30-second deadline", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  let probes = 0;
  const block = Promise.withResolvers<void>();
  const socket = Object.assign(new EventEmitter(), {
    readyState: 1,
    terminate() {},
  });
  const manager = createLiveProfiles(
    async () => {
      if (++probes === 2) await block.promise;
      return { port: 31000, password: "test" };
    },
    async () => "test",
    () => socket as unknown as WebSocket,
  );
  const response = Object.assign(new EventEmitter(), {
    write() {},
    setHeader() {},
  });
  manager.watch(response as unknown as ServerResponse);
  t.after(() => response.emit("close"));
  await Promise.all([manager.discover(), manager.discover()]);
  assert.equal(probes, 1);
  t.mock.timers.tick(22000);
  await Promise.all([manager.discover(), manager.discover()]);
  assert.equal(probes, 2);
  t.mock.timers.tick(9000);
  const expired = manager.discover();
  block.resolve();
  await expired;
  assert.equal(probes, 2);
});
test("auto-open overlaps directory discovery only and discards stale or failed scans", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  let scans = 0;
  const scan = async (): Promise<string[] | "multiple"> => {
    scans++;
    return "multiple";
  };
  const cold = sessionReader(false, scan);
  assert.equal(scans, 0);
  assert.equal(await cold(), "multiple");
  const warm = sessionReader(true, scan);
  assert.equal(scans, 2);
  assert.equal(await warm(), "multiple");
  assert.equal(scans, 2);
  const stale = sessionReader(true, scan);
  t.mock.timers.tick(5001);
  assert.equal(await stale(), "multiple");
  assert.equal(scans, 4);
  const failed = sessionReader(true, async () => {
    if (++scans === 5) throw Error();
    return [];
  });
  assert.equal(await failed(), null);
  assert.equal(scans, 6);
});

import test from "node:test";
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { players } from "../domain/games";
import {
  matchesIdentity,
  profilePath,
  splitIdentity,
} from "../domain/identity";
import {
  parseSession,
  phaseRoute,
  rankRoute,
  readClient,
} from "../scripts/league/client";
import { createProfileReader, publicProfile } from "../scripts/league/profile";
import { localOnly } from "../scripts/league/plugin";

test("a pasted ID splits into a display name and an exact string tag", () => {
  assert.deepEqual(splitIdentity(" 青雾 ＃０１２３４ "), {
    name: "青雾",
    number: "01234",
  });
  assert.deepEqual(splitIdentity("青雾"), { name: "青雾", number: null });
  assert.deepEqual(splitIdentity("青雾#"), { name: "青雾", number: "" });
  const sameName = [players[1], { ...players[1], tag: "1234" }];
  assert.equal(
    sameName.filter((p) => matchesIdentity(p, "青雾", "")).length,
    2,
  );
  assert.deepEqual(
    sameName.filter((p) => matchesIdentity(p, "青", "01234")),
    [players[1]],
  );
  assert.ok(!matchesIdentity(players[1], "青雾", "012"));
  assert.ok(!matchesIdentity(players[1], "风", "01234"));
  assert.ok(!matchesIdentity(players[1], "青雾", "abc"));
});
test("read only a well-formed local HTTPS session", () => {
  const valid = "LeagueClient:8181:40005:example:https";
  assert.deepEqual(parseSession(valid + "\n"), {
    port: 40005,
    password: "example",
  });
  for (const v of [
    valid.replace("https", "http"),
    valid + ":extra",
    valid.replace("40005", "99999"),
    valid.replace("LeagueClient", "external"),
    valid.replace("40005", "0"),
  ])
    assert.equal(parseSession(v), null);
  assert.throws(() =>
    readClient({ port: 41001, password: "test" }, "", "/untrusted" as never),
  );
});
test("local route rejects foreign origins, forwarders, query params and missing headers", () => {
  const host = "127.0.0.1:5173";
  const req = {
    headers: { host, "x-riftfolio-local": "1" },
    socket: { remoteAddress: "127.0.0.1", localPort: 5173 },
    method: "GET",
    url: profilePath,
  };
  const allow = (obj: unknown) => localOnly(obj as IncomingMessage);
  assert.ok(allow(req));
  for (const change of [
    { method: "POST" },
    { url: profilePath + "?path=elsewhere" },
    { socket: { ...req.socket, remoteAddress: "192.0.2.1" } },
    { headers: { host } },
  ])
    assert.ok(!allow({ ...req, ...change }));
  for (const change of [
    { host: "other.test:5173" },
    { origin: "http://127.0.0.1:3000" },
    { "sec-fetch-site": "cross-site" },
  ])
    assert.ok(!allow({ ...req, headers: { ...req.headers, ...change } }));
});
const sample = {
  puuid: "private-user",
  gameName: "玩家甲",
  displayName: "旧名字",
  tagLine: "01234",
  profileIconId: 5,
  summonerLevel: 101,
  accountId: 1138,
};
test("only public, normalized fields leave the client adapter", () => {
  assert.equal(publicProfile({}), null);
  assert.equal(publicProfile({ puuid: "abc", gameName: "" }), null);
  const p = publicProfile(sample)!;
  assert.equal(p.name, sample.gameName);
  assert.equal(p.tag, sample.tagLine);
  assert.ok(!JSON.stringify(p).includes("private-user"));
  assert.deepEqual(Object.keys(p).sort(), [
    "avatar",
    "id",
    "level",
    "name",
    "profileIconId",
    "tag",
  ]);
  const fallback = publicProfile({
    displayName: "新名字#CN1",
    summonerId: 551,
  })!;
  assert.equal(fallback.tag, "CN1");
  assert.equal(fallback.level, null);
  assert.equal(fallback.profileIconId, null);
});
test("profile updates on icon change, client switch, logout and disconnect", async () => {
  let connected = true;
  let data: typeof sample | null = sample;
  const icons: string[] = [];
  const read = createProfileReader(
    async () => (connected ? { port: 41356, password: "example" } : null),
    async () => "fixture",
    async (_session, _root, route) => {
      if (route === "/lol-summoner/v1/current-summoner")
        return data ? Buffer.from(JSON.stringify(data)) : null;
      if (route === phaseRoute || route === rankRoute) return null;
      icons.push(route);
      return route.endsWith("/7.jpg")
        ? null
        : Buffer.from([255, 216, 255, data?.profileIconId ?? 0]);
    },
  );
  const first = await read();
  assert.ok(
    first.state === "connected" &&
      first.player.avatar?.startsWith("data:image/jpeg;"),
  );
  assert.equal(icons[0], "/lol-game-data/assets/v1/profile-icons/5.jpg");
  await read();
  assert.equal(icons.length, 1);
  data = { ...sample, profileIconId: 6 };
  const changed = await read();
  assert.ok(changed.state === "connected");
  assert.equal(first.player.id, changed.player.id);
  assert.equal(first.epoch, changed.epoch);
  assert.notEqual(changed.player.avatar, first.player.avatar);
  data = { ...data, puuid: "another", gameName: "玩家乙", profileIconId: 7 };
  const second = await read();
  assert.ok(second.state === "connected");
  assert.notEqual(second.player.id, first.player.id);
  assert.equal(second.player.avatar, null);
  data = null;
  assert.deepEqual(await read(), { state: "waiting" });
  connected = false;
  assert.deepEqual(await read(), { state: "offline" });
  connected = true;
  data = sample;
  const again = await read();
  assert.ok(again.state === "connected");
  assert.equal(again.player.id, first.player.id);
  assert.notEqual(again.epoch, first.epoch);
});
test("ambiguous clients and certificate failures do not expose details or start a request", async () => {
  const fail = async () => {
    throw Error("sensitive details");
  };
  assert.deepEqual(
    await createProfileReader(async () => "multiple", fail, fail)(),
    { state: "multiple" },
  );
  assert.deepEqual(
    await createProfileReader(
      async () => ({ port: 41231, password: "example" }),
      fail,
      fail,
    )(),
    { state: "certificate" },
  );
  assert.deepEqual(await createProfileReader(fail, fail, fail)(), {
    state: "unavailable",
  });
});
test("a new client session on the same port forces a fresh epoch for the same account", async () => {
  let password = "first";
  const reader = createProfileReader(
    async () => ({ port: 41356, password }),
    async () => "fixture",
    async () => Buffer.from(JSON.stringify({ ...sample, profileIconId: 0 })),
  );
  const first = await reader();
  password = "second";
  const next = await reader();
  assert.ok(first.state === "connected" && next.state === "connected");
  assert.equal(next.player.id, first.player.id);
  assert.notEqual(next.epoch, first.epoch);
});

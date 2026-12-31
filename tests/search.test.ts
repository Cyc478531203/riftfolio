import test from "node:test";
import assert from "node:assert/strict";
import { parseQuery } from "../domain/lookup";
import { handleSearch, onlineLookup } from "../lib/player-search";
import { createLookupReader } from "../scripts/league/lookup";
import { publicProfile } from "../scripts/league/profile";
import type { readClient } from "../scripts/league/client";

const q = { name: "测试玩家", tag: "00321", region: "cn" };
const identity = { gameName: q.name, tagLine: q.tag };
const account = {
  ...identity,
  puuid: "opaque-source-identifier",
  privacy: "PUBLIC",
};
const stats = { kills: 7, deaths: 2, assists: 13, win: true };
const row = {
  gameCreation: 1730440000000,
  gameDuration: 1456,
  gameType: "MATCHED_GAME",
  queueId: 420,
};
const source = {
  CN_MATCH_URL: "https://example.com/authorized",
  CN_MATCH_TOKEN: "fixture",
};
const sample = { ...row, championId: 22, ...stats };
const summary = {
  started: row.gameCreation,
  seconds: row.gameDuration,
  queue: 420,
  champion: 22,
  ...stats,
};
const self = { gameName: "玩家自己", puuid: "my-id" };
const owner = publicProfile(self)!.id;
const request = (input: unknown, origin = "https://example.test") => {
  const body = JSON.stringify(input);
  return new Request("https://example.test/api/players", {
    method: "POST",
    body,
    headers: {
      origin,
      "Content-Type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    },
  });
};

test("normalize names and tags, reject malformed and unsupported destinations", () => {
  assert.deepEqual(parseQuery({ ...q, tag: " ００３２１ " }), q);
  assert.equal(parseQuery({ ...q, tag: "KR1" })?.tag, "KR1");
  for (const change of [
    { name: "" },
    { name: "../route" },
    { name: "test#n" },
    { region: "__proto__" },
    { region: "untrusted" },
    { tag: "1&x" },
    { tag: 321 },
  ])
    assert.equal(parseQuery({ ...q, ...change }), null);
});

test("guest search never needs a local session and publishes only public summaries", async () => {
  const res = await handleSearch(request(q), source, async (input, init) => {
    assert.equal(input, source.CN_MATCH_URL);
    assert.equal(init?.redirect, "error");
    assert.deepEqual(JSON.parse(String(init?.body)), identity);
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer fixture",
    );
    return Response.json({
      ...account,
      games: [
        sample,
        { ...sample, gameType: "CUSTOM_GAME" },
        { ...sample, queueId: 3140 },
        { ...sample, gameMode: "PRACTICETOOL" },
        { ...sample, queueId: 0 },
      ],
    });
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control")!, /no-store/);
  const { games, player } = (await res.json()) as {
    games: unknown[];
    player: object;
  };
  assert.deepEqual(games, [summary]);
  assert.ok(!("puuid" in player));
});

test("unconfigured regions and invalid requests never fall back to another source", async () => {
  let calls = 0;
  const send = async () => {
    calls++;
    return Response.json({});
  };
  for (const region of ["cn", "asia", "sea", "europe", "americas"])
    assert.equal(
      (await handleSearch(request({ ...q, region }), {}, send)).status,
      503,
    );
  assert.equal(
    (await handleSearch(request({ ...q, region: "local" }), source, send))
      .status,
    400,
  );
  assert.equal(
    (await handleSearch(request(q, "https://other.test"), source, send)).status,
    403,
  );
  assert.equal(
    (
      await handleSearch(
        request(q),
        { ...source, CN_MATCH_URL: "http://example.com" },
        send,
      )
    ).status,
    503,
  );
  assert.equal(calls, 0);
  for (const [change, status] of [
    [{ privacy: "PRIVATE" }, 403],
    [{ tagLine: "321" }, 404],
    [{ privacy: null }, 502],
  ] as const) {
    assert.deepEqual(
      await onlineLookup(q, source, async () =>
        Response.json({ ...account, games: [sample], ...change }),
      ),
      { status },
    );
  }
});

test("Riot ID resolution uses regional routing and selects by PUUID, never by roster order", async () => {
  const urls: string[] = [];
  const result = await onlineLookup(
    { ...q, region: "sea" },
    { RIOT_API_KEY: "fixture" },
    async (input, init) => {
      const url = String(input);
      urls.push(url);
      assert.equal(new Headers(init?.headers).get("x-riot-token"), "fixture");
      assert.ok(!url.includes("fixture"));
      if (url.includes("by-riot-id")) return Response.json(account);
      if (url.includes("/ids?"))
        return Response.json(["TW2_1", "TW2_2", "TW2_3"]);
      if (url.endsWith("_3")) return new Response(null, { status: 404 });
      const info = {
        ...row,
        queueId: url.endsWith("_2") ? 0 : 420,
        participants: [
          { ...stats, championId: 1, puuid: "stranger", kills: 99 },
          { ...stats, championId: 22, puuid: account.puuid },
        ],
      };
      return Response.json({ info });
    },
  );
  assert.equal(result.status, 200);
  if (result.status === 200) {
    assert.deepEqual(result.data.games, [summary]);
    assert.equal(result.data.partial, true);
    assert.doesNotMatch(
      JSON.stringify(result),
      /stranger|opaque-source-identifier|fixture/,
    );
  }
  assert.equal(new URL(urls[0]).hostname, "asia.api.riotgames.com");
  assert.equal(new URL(urls[1]).hostname, "sea.api.riotgames.com");
  assert.equal(
    (
      await onlineLookup(
        { ...q, region: "asia" },
        { RIOT_API_KEY: "fixture" },
        async () => new Response(null, { status: 429 }),
      )
    ).status,
    429,
  );
});

test("local public lookup checks exact ID, privacy, account switch and custom games", async () => {
  let alias: object = account,
    reads = 0,
    changed = false;
  const encode = (value: object) => Buffer.from(JSON.stringify(value));
  const read: typeof readClient = async (_session, _ca, path) => {
    if (path.endsWith("/current-summoner"))
      return encode(changed && reads ? account : self);
    if (path.startsWith("/lol-summoner/v1/alias/")) {
      assert.equal(
        path,
        "/lol-summoner/v1/alias/lookup?gameName=" +
          encodeURIComponent(q.name) +
          "&tagLine=00321",
      );
      return encode(alias);
    }
    if (path.startsWith("/lol-ranked/v1/ranked-stats/")) {
      assert.equal(path, "/lol-ranked/v1/ranked-stats/" + account.puuid);
      return encode({
        puuid: account.puuid,
        queues: [
          {
            queueType: "RANKED_SOLO_5x5",
            tier: "GOLD",
            division: "II",
            leaguePoints: 36,
          },
        ],
      });
    }
    if (path.endsWith("/" + account.puuid)) return encode(account);
    assert.equal(
      path,
      "/lol-match-history/v1/products/lol/" +
        account.puuid +
        "/matches?begIndex=0&endIndex=20",
    );
    reads++;
    const item = { ...row, participants: [{ championId: 22, stats }] };
    return encode({
      games: {
        games: [
          item,
          { ...item, gameType: "CUSTOM_GAME" },
          { ...item, queueId: 3140 },
          { ...item, gameMode: "PRACTICETOOL" },
          { ...item, queueId: 0 },
          { ...item, participantIdentities: [{ player: self }] },
        ],
      },
    });
  };
  const lookup = createLookupReader(
    async () => ({ port: 31241, password: "fixture" }),
    async () => "fixture",
    read,
  );
  const input = { ...q, region: "local" };
  assert.deepEqual(await lookup("stale", input), { status: 401 });
  assert.deepEqual(await lookup(owner, q), { status: 400 });
  alias = { ...account, privacy: "PRIVATE" };
  assert.deepEqual(await lookup(owner, input), { status: 403 });
  alias = { ...account, tagLine: "321" };
  assert.deepEqual(await lookup(owner, input), { status: 404 });
  assert.equal(reads, 0);
  alias = { puuid: account.puuid };
  const found = await lookup(owner, input);
  assert.equal(found.status, 200);
  if (found.status === 200) {
    assert.deepEqual(found.data.games, [summary]);
    assert.equal(found.data.player.ranks?.solo?.tier, "GOLD");
  }
  assert.ok(!JSON.stringify(found).includes(account.puuid));
  changed = true;
  reads = 0;
  assert.deepEqual(await lookup(owner, input), { status: 401 });
});

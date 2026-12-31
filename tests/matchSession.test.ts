import test from "node:test";
import assert from "node:assert/strict";
import { initialSession, matchSession } from "../domain/matchSession";
import { historyRoute, readClient } from "../scripts/league/client";
import { recentMatches, createHistoryReader } from "../scripts/league/history";
import { publicProfile } from "../scripts/league/profile";
import { GET } from "../app/api/profile/route";
import { historyPath } from "../domain/identity";
import { localOnly } from "../scripts/league/plugin";
import type { IncomingMessage } from "node:http";

const raw = { puuid: "private-id", gameName: "测试", tagLine: "00123" };
const player = publicProfile(raw)!;
const other = publicProfile({ ...raw, puuid: "other" })!;
const game = {
  gameCreation: 1670421000000,
  gameDuration: 2400,
  queueId: 420,
  gameId: 12345,
  participants: [
    {
      championId: 1,
      stats: { win: true, kills: 9, deaths: 2, assists: 7, teamId: 1 },
    },
  ],
  participantIdentities: [{ player: raw }],
};
const payload = { games: { games: [game] } };
const games = recentMatches(payload)!;
const login = {
  type: "client",
  client: { state: "connected", player, epoch: "first" },
} as const;
const logout = { type: "client", client: { state: "offline" } } as const;
const connected = matchSession(initialSession, login);
const loaded = {
  type: "loaded",
  revision: connected.revision,
  games,
  now: 123,
} as const;
const ready = matchSession(connected, loaded);
const retained = matchSession(ready, logout);

test("cold start and public Worker never return player history", async () => {
  for (const state of [
    "browser",
    "checking",
    "waiting",
    "offline",
    "unavailable",
    "certificate",
    "multiple",
  ] as const) {
    const s = matchSession(initialSession, {
      type: "client",
      client: { state },
    });
    assert.equal(s.snapshot, undefined);
    assert.equal(matchSession(s, { type: "refresh" }).status, "idle");
  }
  const res = GET();
  assert.equal(res.status, 401);
  assert.match(res.headers.get("cache-control")!, /no-store/);
});
test("exiting League keeps only the last successful read until Riftfolio exits", () => {
  assert.deepEqual(retained.snapshot, { player, games, updated: 123 });
  assert.equal(matchSession(retained, { type: "refresh" }), retained);
  assert.equal(matchSession(retained, { ...loaded, games: [] }), retained);
  const exited = matchSession(retained, { type: "exit" });
  assert.equal(exited.snapshot, undefined);
  assert.equal(matchSession(exited, logout).snapshot, undefined);
  assert.equal(matchSession(exited, loaded).snapshot, undefined);
});
test("same-account re-login invalidates previous data even if the next read fails", () => {
  const back = matchSession(retained, login);
  assert.equal(back.status, "loading");
  assert.equal(back.snapshot, undefined);
  assert.ok(back.revision > connected.revision);
  assert.equal(matchSession(back, loaded), back);
  assert.equal(
    matchSession(back, { type: "failed", revision: back.revision }).snapshot,
    undefined,
  );
  const newer = matchSession(back, {
    ...loaded,
    revision: back.revision,
    now: 456,
    games: [],
  });
  assert.deepEqual(newer.snapshot, { player, updated: 456, games: [] });
});
test("a profile poll does not reload games, a new login or account does", () => {
  assert.equal(matchSession(ready, login).revision, ready.revision);
  for (const client of [
    { ...login.client, epoch: "other" },
    { ...login.client, player: other },
  ]) {
    const changed = matchSession(ready, { type: "client", client });
    assert.equal(changed.status, "loading");
    assert.equal(changed.snapshot, undefined);
    assert.equal(matchSession(changed, loaded), changed);
  }
});
test("logout cancels an in-flight request without discarding previous success", () => {
  const refreshing = matchSession(ready, { type: "refresh" });
  const offline = matchSession(refreshing, logout);
  assert.deepEqual(offline.snapshot, ready.snapshot);
  assert.equal(
    matchSession(offline, {
      ...loaded,
      revision: refreshing.revision,
      games: [],
    }),
    offline,
  );
  assert.equal(
    matchSession(matchSession(connected, logout), loaded).snapshot,
    undefined,
  );
});
test("summary whitelists fields and never guesses a player from a roster", () => {
  assert.deepEqual(games, [
    {
      started: game.gameCreation,
      seconds: 2400,
      queue: 420,
      champion: 1,
      kills: 9,
      deaths: 2,
      assists: 7,
      win: true,
    },
  ]);
  assert.deepEqual(recentMatches({ games: { games: [] } }), []);
  assert.equal(
    recentMatches({
      games: {
        games: [
          {
            ...game,
            participants: [...game.participants, ...game.participants],
          },
        ],
      },
    }),
    null,
  );
  assert.equal(recentMatches({ unknown: true }), null);
});
test("only same-origin loopback can read the current account's fixed route", () => {
  const request = {
    url: historyPath,
    method: "GET",
    socket: { localPort: 5173, remoteAddress: "127.0.0.1" },
    headers: {
      host: "127.0.0.1:5173",
      "x-riftfolio-local": "1",
      origin: "http://127.0.0.1:5173",
    },
  };
  assert.ok(localOnly(request as unknown as IncomingMessage));
  for (const extra of [
    { url: historyPath + "?id=another" },
    { method: "POST" },
    { headers: { ...request.headers, origin: "https://other.test" } },
  ])
    assert.ok(
      !localOnly({ ...request, ...extra } as unknown as IncomingMessage),
    );
  assert.throws(() =>
    readClient(
      { port: 3333, password: "test" },
      "fixture",
      "/lol-match-history/v1/products/lol/another/matches" as typeof historyRoute,
    ),
  );
});
test("local API rechecks the account around every read and handles an unsupported client", async () => {
  let changed = false;
  let reads = 0;
  let unsupported = false;
  const history = createHistoryReader(
    async () => ({ port: 32000, password: "test" }),
    async () => "fixture",
    async (_session, _ca, route) => {
      if (route === historyRoute) {
        reads++;
        return unsupported ? null : Buffer.from(JSON.stringify(payload));
      }
      assert.equal(route, "/lol-summoner/v1/current-summoner");
      return Buffer.from(
        JSON.stringify(changed && reads ? { ...raw, puuid: "other" } : raw),
      );
    },
  );
  assert.deepEqual(await history(other.id), { status: 401 });
  assert.equal(reads, 0);
  assert.deepEqual(await history(player.id), { status: 200, games });
  reads = 0;
  changed = true;
  assert.deepEqual(await history(player.id), { status: 401 });
  changed = false;
  unsupported = true;
  assert.deepEqual(await history(player.id), { status: 503 });
  const offline = createHistoryReader(async () => null);
  assert.deepEqual(await offline(player.id), { status: 401 });
});
test("local practice is filtered by mode or queue before validation while regular customs stay visible", () => {
  const modes = [
    {
      ...game,
      gameType: "CUSTOM_GAME",
      queueId: 3140,
      gameMode: "PRACTICETOOL",
      isCustomGame: false,
    },
    { ...game, gameMode: "practice_tool" },
    { ...game, queueId: 3140 },
    { gameMode: "PRACTICETOOL" },
  ];
  const regular = {
    ...game,
    queueId: 0,
    gameMode: "CLASSIC",
    gameType: "CUSTOM_GAME",
  };
  assert.deepEqual(recentMatches({ games: { games: modes } }), []);
  assert.deepEqual(recentMatches({ games: { games: [...modes, regular] } }), [
    { ...games[0], queue: 0 },
  ]);
  assert.deepEqual(
    recentMatches({ games: { games: [...modes, game] } }),
    games,
  );
});
test("an older helper cannot add practice to the retained account snapshot or preference samples", () => {
  const incoming = [
    { ...games[0], started: games[0].started + 10, queue: 3140 },
    ...games,
  ];
  const result = matchSession(connected, { ...loaded, games: incoming });
  assert.deepEqual(result.snapshot?.games, games);
  assert.deepEqual(matchSession(result, logout).snapshot?.games, games);
});

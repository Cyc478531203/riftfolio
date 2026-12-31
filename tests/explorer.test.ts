import test from "node:test";
import assert from "node:assert/strict";
import {
  historyStats,
  isHistoryLimit,
  type RecentMatch,
} from "../domain/history";
import { initialSession, matchSession } from "../domain/matchSession";
import { currentRanks } from "../scripts/league/rank";
import { isRemake, runeChoice, scoreboard } from "../lib/match-data";
import { matchIndex } from "../scripts/league/matchIndex";
import { createLookupReader } from "../scripts/league/lookup";
import { createHistoryReader, readPages } from "../scripts/league/history";
import { createDetailReader } from "../scripts/league/detail";
import { publicProfile } from "../scripts/league/profile";
import { onlineLookup } from "../lib/player-search";
import { readClient } from "../scripts/league/client";

const raw = (value: unknown) => Buffer.from(JSON.stringify(value));
const self = {
  gameName: "本人",
  tagLine: "00007",
  puuid: "fixture-current-id",
};
const player = publicProfile(self)!;
const stats = {
  kills: 6,
  deaths: 2,
  assists: 8,
  win: true,
  perk0: 8112,
  perk1: 8143,
  perk2: 8137,
  perk3: 8106,
  perk4: 8226,
  perk5: 8210,
};
const base = {
  gameCreation: 1740000000000,
  gameId: 9000,
  gameDuration: 1456,
  queueId: 420,
  gameType: "MATCHED_GAME",
};
const game: RecentMatch = {
  started: base.gameCreation,
  seconds: 1456,
  queue: 420,
  champion: 1,
  kills: 6,
  deaths: 2,
  assists: 8,
  win: true,
  lane: "上单",
};
const participants = Array.from({ length: 10 }, (_, i) => ({
  participantId: i + 1,
  teamId: i < 5 ? 100 : 200,
  championId: i + 1,
  stats: { ...stats, win: i < 5 },
  teamPosition: "TOP",
}));
const full = {
  ...base,
  participants,
  participantIdentities: participants
    .map(({ participantId: id }) => ({
      participantId: id,
      player: {
        gameName: "测试" + id,
        tagLine: "0012",
        puuid: "private-id",
        privacy: id === 4 ? "PRIVATE" : "PUBLIC",
      },
    }))
    .reverse(),
};
function page(start: number, n = 21) {
  return raw({
    games: {
      games: Array.from({ length: n }, (_, i) => ({
        ...base,
        gameId: base.gameId - start - i,
        gameCreation: base.gameCreation - (start + i) * 10000,
        participants: [participants[0]],
      })),
    },
  });
}

test("20, 50, 100 trim overlapping pages; repeated/capped pages and unavailable pages never duplicate rows", async () => {
  for (const n of [20, 50, 100] as const) {
    assert.ok(isHistoryLimit(n));
    const calls: number[] = [];
    const result = await readPages(async (route) => {
      const start = Number(
        new URL(route, "https://test.invalid").searchParams.get("begIndex"),
      );
      calls.push(start);
      return page(start);
    }, n);
    assert.equal(result?.games.length, n);
    assert.equal(result?.games[0].keystone, 8112);
    assert.equal(result?.games[0].secondaryStyle, 8200);
    assert.equal(result?.games.at(-1)?.started, game.started - (n - 1) * 10000);
    assert.equal(calls.length, Math.ceil(n / 20));
  }
  assert.ok(!isHistoryLimit(1000));
  const limited = await readPages(async () => page(0), 100);
  assert.equal(limited?.games.length, 21);
  assert.equal(limited?.partial, true);
  const interrupted = await readPages(
    async (path) => (path.includes("begIndex=0") ? page(0, 20) : null),
    50,
  );
  assert.equal(interrupted?.games.length, 20);
  assert.equal(interrupted?.partial, true);
  assert.equal(
    (await readPages(async () => page(0, 12), 50))?.games.length,
    12,
  );
});
test("KD uses kills only, two most played lanes, remakes excluded even for zero deaths", () => {
  const totals = historyStats([
    game,
    game,
    { ...game, lane: "辅助" },
    { ...game, lane: "辅助", win: false },
    { ...game, lane: "中单" },
    { ...game, lane: undefined },
    { ...game, remake: true, lane: "打野", kills: 100 },
  ]);
  assert.deepEqual(totals, {
    wins: 5,
    losses: 1,
    remakes: 1,
    rate: "83%",
    kd: "3.00",
    lanes: [
      ["上单", 2],
      ["辅助", 2],
    ],
  });
  assert.equal(historyStats([{ ...game, remake: true }]).rate, "—");
  assert.equal(historyStats([{ ...game, deaths: 0 }]).kd, "∞");
  assert.equal(isRemake({ ...base, gameDuration: 140 }), false);
  assert.ok(
    isRemake({
      ...base,
      participants: [{ stats: { gameEndedInEarlySurrender: true } }],
    }),
  );
  assert.ok(
    isRemake({
      ...base,
      gameDuration: 208,
      participants: [{ stats: { gameEndedInSurrender: true } }],
    }),
  );
  assert.equal(isRemake({ ...base, gameEndedInSurrender: true }), false);
});
test("two current queues survive independently and unrelated queues do not overwrite them", () => {
  const ranks = currentRanks(
    raw({
      queues: [
        {
          queueType: "RANKED_FLEX_SR",
          tier: "EMERALD",
          division: "III",
          leaguePoints: 72,
        },
        {
          queueType: "RANKED_SOLO_5x5",
          tier: "DIAMOND",
          division: "II",
          leaguePoints: 0,
        },
        { queueType: "RANKED_TFT", tier: "CHALLENGER" },
      ],
    }),
  );
  assert.equal(ranks?.solo?.tier, "DIAMOND");
  assert.equal(ranks?.solo?.lp, 0);
  assert.equal(ranks?.flex?.tier, "EMERALD");
  assert.deepEqual(
    currentRanks(raw({ queueMap: { RANKED_FLEX_SR: { tier: "UNRANKED" } } })),
    { flex: null },
  );
});
test("only the actual primary rune and secondary tree cross the history boundary", () => {
  assert.deepEqual(runeChoice({ ...stats, perkSubStyle: 8300 }), {
    keystone: 8112,
    secondaryStyle: 8300,
  });
  assert.deepEqual(runeChoice({ perk0: 8010, perk4: 0, perk5: 8345 }), {
    keystone: 8010,
    secondaryStyle: 8300,
  });
  assert.deepEqual(
    runeChoice({ perk0: 8100, perkSubStyle: 8345, perk4: "8444" }),
    {},
  );
  assert.deepEqual(runeChoice({ perk0: 8143, perkSubStyle: 8300 }), {
    secondaryStyle: 8300,
  });
  assert.deepEqual(
    runeChoice({
      perks: {
        styles: [
          { description: "subStyle", style: 8300 },
          {
            description: "primaryStyle",
            selections: [{ perk: 8112 }, { perk: 8143 }],
          },
        ],
      },
    }),
    { keystone: 8112, secondaryStyle: 8300 },
  );
  assert.deepEqual(
    runeChoice({
      perks: {
        styles: [{ description: "subStyle", selections: [{ perk: 8304 }] }],
      },
    }),
    { secondaryStyle: 8300 },
  );
});
test("ten participants use matched identities without private IDs or minor rune selections", () => {
  const roster = scoreboard(full)!;
  assert.equal(roster.players.length, 10);
  assert.equal(roster.players[0].name, "测试1");
  assert.equal(roster.players[3].name, undefined);
  assert.equal(roster.players[0].keystone, 8112);
  assert.equal(roster.players[0].secondaryStyle, 8200);
  assert.doesNotMatch(JSON.stringify(roster), /8143|8226|8210|8106/);
  assert.doesNotMatch(JSON.stringify(roster), /private-id|puuid|测试4/);
  assert.equal(
    scoreboard({ ...full, participants: participants.slice(1) }),
    undefined,
  );
  assert.equal(
    scoreboard({
      ...full,
      participants: [participants[1], ...participants.slice(1)],
    }),
    undefined,
  );
});
test("detail checks an accessible match and account before and after, refuses direct ID requests", async () => {
  let requests = 0,
    switched = false;
  const load = createDetailReader(
    async () => ({ port: 32000, password: "test" }),
    async () => "test",
    async (_session, _root, path) => {
      if (path.endsWith("current-summoner"))
        return raw(
          switched && requests > 1 ? { ...self, puuid: "changed" } : self,
        );
      if (path.includes("/matches?")) return page(0);
      assert.equal(path, "/lol-match-history/v1/games/9000");
      requests++;
      return raw(full);
    },
  );
  const input = { started: game.started, champion: 1 };
  assert.equal((await load(player.id, { ...input, id: 9000 })).status, 400);
  assert.equal(
    (await load(player.id, { ...input, started: 1000 })).status,
    404,
  );
  assert.equal((await load(player.id, { ...input, page: 100 })).status, 400);
  assert.equal(requests, 0);
  assert.equal((await load(player.id, input)).status, 200);
  switched = true;
  assert.equal((await load(player.id, input)).status, 401);
  assert.throws(() =>
    readClient(
      { port: 1234, password: "test" },
      "test",
      "/lol-match-history/v1/games/9000?target=elsewhere" as never,
    ),
  );
});
test("a stale window never overwrites a new one, and login clears cached rosters", () => {
  const login = {
    type: "client",
    client: { state: "connected", player, epoch: "a" },
  } as const;
  const before = matchSession(initialSession, login);
  const changed = matchSession(before, { type: "limit", limit: 100 });
  const stale = {
    type: "loaded",
    revision: before.revision,
    games: [game],
    now: 1,
  } as const;
  assert.equal(matchSession(changed, { ...stale, games: [game] }), changed);
  const loaded = matchSession(changed, {
    type: "loaded",
    revision: changed.revision,
    games: [game],
    now: 1,
  });
  const viewed = matchSession(loaded, {
    type: "details",
    game,
    board: scoreboard(full)!,
    epoch: "a",
  });
  const next = matchSession(viewed, {
    type: "loaded",
    revision: changed.revision,
    games: [{ ...game, started: game.started + 10000 }],
    now: 2,
  });
  assert.equal(next.snapshot?.games.length, 2);
  const retained = matchSession(next, {
    type: "client",
    client: { state: "offline" },
  });
  assert.equal(retained.snapshot?.games[1].scoreboard?.players.length, 10);
  assert.equal(matchSession(retained, login).snapshot, undefined);
  assert.equal(matchSession(retained, { type: "exit" }).snapshot, undefined);
});
test("online lookup requests the chosen page and normalizes match-v5 runes and Riot IDs", async () => {
  const puuid = "fixture-authorized-account";
  const res = await onlineLookup(
    { name: "测试", tag: "007", region: "asia", limit: 50, offset: 40 },
    { RIOT_API_KEY: "test" },
    async (input) => {
      const url = String(input);
      if (url.includes("by-riot-id"))
        return Response.json({ puuid, gameName: "测试", tagLine: "007" });
      if (url.includes("/ids?")) {
        assert.ok(url.endsWith("start=40&count=10"));
        return Response.json(["KR_123"]);
      }
      return Response.json({
        info: {
          ...base,
          participants: participants.map((p, i) => ({
            ...stats,
            championId: p.championId,
            teamId: p.teamId,
            teamPosition: p.teamPosition,
            puuid: i ? "another" + i : puuid,
            riotIdGameName: "玩家" + i,
            riotIdTagline: "321",
            perks: {
              styles: [
                { selections: [{ perk: 8112 }, { perk: 8143 }] },
                { style: 8300, selections: [{ perk: 8304 }] },
              ],
            },
          })),
        },
      });
    },
  );
  assert.ok(res.status === 200);
  const row = res.data.games[0];
  assert.equal(row.lane, "上单");
  assert.equal(row.keystone, 8112);
  assert.equal(row.secondaryStyle, 8300);
  assert.equal(row.scoreboard?.players[1].keystone, 8112);
  assert.equal(row.scoreboard?.players[1].secondaryStyle, 8300);
  assert.equal(row.scoreboard?.players[1].name, "玩家1");
  assert.doesNotMatch(JSON.stringify(res), /puuid|fixture-authorized-account/);
});
test("a validated list skips the second page read while public permission is still checked on every open", async () => {
  const discover = async () => ({ port: 31000, password: "fixture" });
  const source = { matches: matchIndex() };
  const root = async () => "test";
  let pages = 0,
    privateProfile = false,
    details = 0;
  const read: typeof readClient = async (_session, _ca, path) => {
    if (path.endsWith("current-summoner")) return raw(self);
    if (path.includes("alias/lookup"))
      return raw({
        gameName: "目标",
        tagLine: "0123",
        puuid: "x".repeat(30),
        privacy: privateProfile ? "PRIVATE" : "PUBLIC",
      });
    if (path.includes("matches?")) {
      pages++;
      return page(0);
    }
    if (path.endsWith("games/9000")) {
      details++;
      return raw(full);
    }
    return null;
  };
  const load = createHistoryReader(discover, root, read, undefined, source);
  const lookup = createLookupReader(discover, root, read, source);
  const board = createDetailReader(discover, root, read, source);
  const input = { started: game.started, champion: 1 };
  assert.equal((await load(player.id)).status, 200);
  assert.equal((await board(player.id, input)).status, 200);
  assert.equal(pages, 1);
  const query = { name: "目标", tag: "0123", region: "local" };
  assert.equal((await lookup(player.id, query)).status, 200);
  assert.equal((await board(player.id, { ...input, query })).status, 200);
  assert.equal(pages, 2);
  privateProfile = true;
  assert.equal((await board(player.id, { ...input, query })).status, 403);
  assert.equal(details, 2);
  source.matches = matchIndex();
  assert.equal((await board(player.id, input)).status, 200);
  assert.equal(pages, 3);
});
test("switching to an already loaded window is local, an explicit refresh still requests fresh data", () => {
  const session = matchSession(initialSession, {
    type: "client",
    client: { state: "connected", player, epoch: "test" },
  });
  const loaded = matchSession(session, {
    type: "loaded",
    revision: session.revision,
    games: Array.from({ length: 50 }, (_, i) => ({
      ...game,
      started: game.started - i,
    })),
    now: 1,
  });
  const smaller = matchSession(loaded, { type: "limit", limit: 20 });
  const larger = matchSession(smaller, { type: "limit", limit: 50 });
  assert.equal(larger.status, "ready");
  assert.equal(larger.revision, loaded.revision);
  assert.equal(
    matchSession(smaller, { type: "limit", limit: 100 }).status,
    "loading",
  );
  assert.equal(matchSession(larger, { type: "refresh" }).status, "loading");
});
test("practice does not consume a slot in a recent window or enter the detail index", async () => {
  const entries = JSON.parse(page(0, 20).toString());
  entries.games.games[0].queueId = 3140;
  const index = matchIndex()("owner");
  let reads = 0;
  const result = await readPages(
    async (path) => {
      reads++;
      return path.includes("begIndex=0") ? raw(entries) : page(20, 2);
    },
    20,
    undefined,
    undefined,
    index,
  );
  assert.equal(reads, 2);
  assert.equal(result?.games.length, 20);
  assert.ok(result?.games.every((g) => g.queue === 420));
  assert.equal(result?.games.at(-1)?.page, 20);
  assert.equal(index.find(game), undefined);
  assert.equal(scoreboard({ ...full, gameMode: "PRACTICETOOL" }), undefined);
  assert.equal(scoreboard({ ...full, queueId: 3140 }), undefined);
});
test("an inclusive first page with one practice match needs no extra request", async () => {
  const entries = JSON.parse(page(0, 21).toString());
  entries.games.games[0].gameMode = "PRACTICETOOL";
  let reads = 0;
  const result = await readPages(async () => {
    reads++;
    return raw(entries);
  }, 20);
  assert.equal(reads, 1);
  assert.equal(result?.games.length, 20);
  assert.equal(result?.games[0].started, game.started - 10000);
});

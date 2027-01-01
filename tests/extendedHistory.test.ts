import assert from "node:assert/strict";
import test from "node:test";
import { historyRange, matchWindow } from "../domain/history";
import { sgpHistory } from "../scripts/league/sgp";
import {
  sgpTransport,
  SgpDenied,
  scanLimit,
  type OpenHistory,
} from "../scripts/league/sgpTransport";
import { matchIndex } from "../scripts/league/matchIndex";
import { createHistoryReader } from "../scripts/league/history";
import { createLookupReader, resolvePublic } from "../scripts/league/lookup";
import { createDetailReader } from "../scripts/league/detail";
import { publicProfile } from "../scripts/league/profile";
import type { readClient } from "../scripts/league/client";

const viewer = "viewer".repeat(5),
  target = "public".repeat(5);
const me = { gameName: "本人", tagLine: "001", puuid: viewer };
const account = publicProfile(me)!.id;
const profile = {
  gameName: "对手",
  tagLine: "01234",
  puuid: target,
  privacy: "PUBLIC",
};
const q = { region: "local", name: profile.gameName, tag: profile.tagLine };
const json = (v: unknown) => Buffer.from(JSON.stringify(v));
const discover = async () => ({ port: 30000, password: "test" });
const root = async () => "test";
const start = Date.parse("2026-05-16T01:00:00Z");
function match(n: number, puuid = target, queue = 420) {
  return {
    metadata: { private: false },
    json: {
      gameCreation: start - n * 3600_000,
      gameDuration: 1500,
      gameId: 81000 + n,
      gameType: "MATCHED_GAME",
      queueId: queue,
      gameMode: "CLASSIC",
      participants: Array.from({ length: 10 }, (_, i) => ({
        puuid: i === 6 ? puuid : "member" + i,
        championId: 10 + i,
        participantId: i + 1,
        teamId: i < 5 ? 100 : 200,
        teamPosition: "TOP",
        kills: i,
        deaths: 2,
        assists: 9,
        win: i >= 5,
        riotIdGameName: "名字" + i,
        riotIdTagline: "001",
        item0: 3020,
        item1: 3157,
        perks: {
          styles: [
            { style: 8100, selections: [{ perk: 8112 }] },
            { style: 8300 },
          ],
        },
      })),
    },
  };
}
const page = (offset: number, puuid = target, queue = 420) =>
  Array.from({ length: 20 }, (_, i) => match(offset + i, puuid, queue));
const base = { get: async () => null, viewer, target };

test("an uncached public profile needs the exact Riot ID and a positive privacy check", async () => {
  let cached: Buffer | null = null;
  let fresh = 0;
  const lookup = () =>
    resolvePublic(
      async (path) => {
        if (path.includes("alias/lookup")) return json({ puuid: target });
        if (path.includes("by-puuid-cached")) return cached;
        assert.equal(path, "/lol-summoner/v2/summoners/puuid/" + target);
        fresh++;
        return json(profile);
      },
      { ...q, region: "local" },
    );
  assert.equal((await lookup()).status, 200);
  cached = json({ ...profile, privacy: "PRIVATE" });
  assert.equal((await lookup()).status, 403);
  cached = json({ ...profile, privacy: undefined });
  assert.equal((await lookup()).status, 403);
  cached = json({ ...profile, tagLine: "67890" });
  assert.equal((await lookup()).status, 404);
  assert.equal(fresh, 1);
});

test("scan past an entire practice page, load 100 unique matches and stop on the requested window", async () => {
  const requests: number[] = [];
  const result = await sgpHistory(
    {
      ...base,
      open: async () => async (offset) => {
        requests.push(offset);
        return { games: page(offset, target, offset === 0 ? 3140 : 420) };
      },
    },
    100,
  );
  assert.deepEqual(requests, [0, 20, 40, 60, 80, 100]);
  assert.equal(result?.source, "sgp");
  assert.equal(result?.partial, false);
  assert.equal(new Set(result?.games.map((g) => g.started)).size, 100);
  assert.equal(result?.games[0].kills, 6);
  assert.equal(result?.games[0].lane, "上单");
  assert.equal(result?.games.at(-1)?.sgpPage, 100);
  assert.equal(result?.games[0].items, undefined);
  assert.equal(result?.games[0].scoreboard, undefined);
  assert.doesNotMatch(JSON.stringify(result), /puuid|member|81000|名字/);
});
test("a sparse public profile can include a game 350 days old, with no arbitrary date cutoff", async () => {
  const rows = [match(350 * 24), match(90 * 24), match(180 * 24, target, 440)];
  const result = await sgpHistory(
    { ...base, open: async () => async () => ({ games: rows }) },
    50,
  );
  assert.equal(result?.games.length, 3);
  const range = historyRange(result!.games, start);
  assert.deepEqual(range, {
    latest: "2026-02-15",
    earliest: "2025-05-31",
    relative: "90 天前",
    days: 90,
  });
  assert.equal(matchWindow(result!.games, 20, 440).games.length, 1);
  assert.equal(historyRange([], start), undefined);
  const game = result!.games[0];
  assert.equal(
    historyRange(
      [
        { ...game, queue: 3140 },
        { ...game, started: start + 1000 },
      ],
      start,
    ),
    undefined,
  );
  const midnight = Date.parse("2026-05-15T16:00:00Z");
  assert.equal(
    historyRange([{ ...game, started: midnight - 1 }], midnight)?.relative,
    "昨天",
  );
});
test("foreign participants, ambiguous matches, private games and practices never enter public stats", async () => {
  const hidden = match(2);
  hidden.metadata.private = true;
  const custom = match(3);
  custom.json.gameType = "CUSTOM_GAME";
  const training = match(4);
  training.json.gameMode = "PRACTICETOOL";
  const duplicate = match(6);
  duplicate.json.participants[1].puuid = target;
  const games = [
    match(1, viewer),
    hidden,
    custom,
    training,
    match(5, target, 3140),
    duplicate,
    match(7),
    match(7),
  ];
  const result = await sgpHistory(
    { ...base, open: async () => async () => ({ games }) },
    20,
  );
  assert.equal(result?.games.length, 1);
  assert.equal(result?.games[0].started, match(7).json.gameCreation);
  assert.ok(result?.partial);
});
test("repeat or broken second pages return the available games and clearly mark a partial result", async () => {
  for (const repeated of [true, false]) {
    let calls = 0;
    const result = await sgpHistory(
      {
        ...base,
        open: async () => async (offset) => {
          calls++;
          if (offset && !repeated) throw Error();
          return { games: page(0) };
        },
      },
      50,
    );
    assert.equal(calls, 2);
    assert.equal(result?.games.length, 20);
    assert.equal(result?.partial, true);
  }
});
test("client owner, public identity, permission and details stay isolated through a lookup", async () => {
  let visible = true,
    reads = 0,
    privacyReads = 0,
    changed = false,
    now = 1;
  const read: typeof readClient = async (_s, _ca, path) => {
    if (path.endsWith("current-summoner")) return json(changed ? profile : me);
    if (path.includes("alias/lookup")) {
      privacyReads++;
      return json({ ...profile, privacy: visible ? "PUBLIC" : "PRIVATE" });
    }
    return null;
  };
  const sgp: OpenHistory = async (_get, who, id) => {
    assert.equal(who, viewer);
    return async (offset) => {
      reads++;
      return { games: page(offset, id) };
    };
  };
  const src = { matches: matchIndex(() => now), sgp };
  const own = await createHistoryReader(
    discover,
    root,
    read,
    () => "中单",
    src,
  )(account);
  assert.equal(own.status, 200);
  if (own.status !== 200) return;
  assert.equal(own.games[0].scoreboard?.players.length, 10);
  assert.deepEqual(own.games[0].items, [3020, 3157]);
  assert.equal(own.games[0].lane, "中单");
  const lookup = createLookupReader(discover, root, read, src);
  const result = await lookup(account, q, 50);
  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  assert.equal(result.data.games.length, 50);
  assert.equal(privacyReads, 2);
  assert.equal(reads, 4);
  const board = createDetailReader(discover, root, read, src);
  const { started, champion, sgpPage } = result.data.games[42];
  const input = { started, champion, sgpPage, query: q };
  const detail = await board(account, input);
  assert.equal(detail.status, 200);
  if (detail.status === 200) {
    assert.equal(detail.data.players.length, 10);
    assert.equal(detail.data.players[6].keystone, 8112);
    assert.equal(detail.data.players[6].secondaryStyle, 8300);
    assert.equal(detail.data.players[6].items?.[0], 3020);
    assert.doesNotMatch(JSON.stringify(detail), /puuid|member|publicpublic/);
  }
  assert.equal(reads, 4);
  now += 120001;
  assert.equal((await board(account, input)).status, 200);
  assert.equal(reads, 5);
  assert.equal(
    (await board(account, { ...input, sgpPage: scanLimit })).status,
    400,
  );
  visible = false;
  assert.equal((await board(account, input)).status, 403);
  assert.equal((await lookup(account, q)).status, 403);
  assert.equal(reads, 5);
  visible = true;
  const flip = createLookupReader(discover, root, read, {
    ...src,
    sgp: async () => async () => {
      changed = true;
      return { games: page(0) };
    },
  });
  assert.equal((await flip(account, q)).status, 401);
});
test("only a first page outage can fall back, an access denial never does", async () => {
  let local = 0;
  const read: typeof readClient = async (_s, _c, path) => {
    if (path.endsWith("current-summoner")) return json(me);
    if (path.includes("alias/lookup")) return json(profile);
    if (path.includes("/matches?")) {
      local++;
      return json({ games: { games: [] } });
    }
    return null;
  };
  const query = (sgp: OpenHistory) =>
    createLookupReader(discover, root, read, { matches: matchIndex(), sgp })(
      account,
      q,
      50,
    );
  const a = await query(async () => async () => {
    throw Error();
  });
  assert.equal(a.status, 200);
  if (a.status === 200) assert.equal(a.data.source, "lcu-fallback");
  const b = await query(async () => async (offset) => {
    if (offset) throw new SgpDenied();
    return { games: page(0) };
  });
  assert.equal(b.status, 403);
  const c = await query(async () => async () => ({ games: [] }));
  assert.equal(c.status, 200);
  if (c.status === 200) assert.equal(c.data.games.length, 0);
  assert.equal(local, 1);
});
test("transport uses a trusted shard, bounded offsets, one viewer and no redirects", async () => {
  const data = {
    subject: viewer,
    issuer: "http://hn1-bcs-internal.lol.qq.com:28088",
    accessToken: "dummy-token-for-test",
  };
  let calls = 0;
  const connect = sgpTransport(async (url, options) => {
    calls++;
    const v = new URL(String(url));
    assert.equal(v.origin, "https://hn1-k8s-sgp.lol.qq.com:21019");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.equal(v.search, "?startIndex=20&count=20");
    assert.equal(v.href.includes(data.accessToken), false);
    return new Response("{}", { status: 403 });
  });
  await assert.rejects(
    connect(async () => json({ ...data, subject: target }), viewer, target),
    SgpDenied,
  );
  assert.equal(
    await connect(
      async () => json({ ...data, issuer: data.issuer + ".example.org" }),
      viewer,
      target,
    ),
    null,
  );
  assert.equal(
    await connect(async () => json(data), viewer, target + "/path"),
    null,
  );
  const read = await connect(async () => json(data), viewer, target);
  assert.ok(read);
  for (const n of [-20, 0.5, 19, scanLimit]) await assert.rejects(read(n));
  await assert.rejects(read(20), SgpDenied);
  assert.equal(calls, 1);
});

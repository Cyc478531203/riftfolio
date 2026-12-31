import test from "node:test";
import assert from "node:assert/strict";
import { historyStats, matchWindow, type RecentMatch } from "../domain/history";
import { laneOf } from "../lib/match-data";
import { localAssignment, positionBook } from "../scripts/league/positions";
import { createProfileReader } from "../scripts/league/profile";
import { createHistoryReader, readPages } from "../scripts/league/history";
import {
  phaseRoute,
  selectionRoute,
  historyRoute,
  type readClient,
} from "../scripts/league/client";

const encode = (o: unknown) => Buffer.from(JSON.stringify(o));
const draft = {
  gameId: 112233,
  localPlayerCellId: 0,
  myTeam: [
    { cellId: 1, assignedPosition: "jungle" },
    { cellId: 0, assignedPosition: "top" },
  ],
};
const suspect = { timeline: { lane: "JUNGLE" }, spell1Id: 4, spell2Id: 12 };
const game = {
  started: 1800000,
  seconds: 1520,
  queue: 420,
  champion: 24,
  kills: 6,
  deaths: 2,
  assists: 4,
  win: true,
  lane: "上单",
} as const;
const raw = encode({
  games: {
    games: [
      {
        gameId: "112233",
        gameCreation: game.started,
        gameDuration: game.seconds,
        queueId: 420,
        gameType: "MATCHED_GAME",
        participants: [
          {
            championId: 24,
            ...suspect,
            stats: {
              win: true,
              kills: 6,
              deaths: 2,
              assists: 4,
              item0: 3020,
              perk0: 8112,
            },
          },
        ],
      },
    ],
  },
});

test("queue filters select within the chosen history window and recompute all metrics", () => {
  const games: RecentMatch[] = Array.from({ length: 23 }, (_, i) => ({
    ...game,
    queue: i < 2 ? 420 : i < 19 ? 450 : 440,
    win: i !== 19,
    lane: i >= 19 ? "打野" : "上单",
    remake: i === 1,
  }));
  const all = matchWindow(games, 20, 0);
  assert.equal(all.sample, 20);
  assert.equal(all.games.length, 20);
  const solo = matchWindow(games, 20, 420);
  assert.equal(solo.games.length, 2);
  assert.deepEqual(historyStats(solo.games), {
    wins: 1,
    losses: 0,
    remakes: 1,
    rate: "100%",
    kd: "3.00",
    lanes: [["上单", 1]],
  });
  const flex = matchWindow(games, 20, 440);
  assert.equal(flex.games.length, 1);
  assert.equal(historyStats(flex.games).rate, "0%");
  assert.equal(matchWindow(games, 50, 440).games.length, 4);
  assert.equal(matchWindow([game], 100, 440).games.length, 0);
  assert.equal(games.length, 23);
});
test("only the local cell's final assignment belongs to this login and game", () => {
  const book = positionBook();
  book.begin("owner", "a");
  book.record("owner", "a", encode(draft));
  assert.equal(book.lane("owner", 112233), "上单");
  assert.equal(book.lane("other", 112233), undefined);
  assert.equal(book.lane("owner", 123), undefined);
  book.record(
    "owner",
    "a",
    encode({ ...draft, myTeam: [{ cellId: 0, assignedPosition: "utility" }] }),
  );
  assert.equal(book.lane("owner", 112233), "辅助");
  book.begin("owner", "b");
  book.record("owner", "a", encode(draft));
  assert.equal(book.lane("owner", 112233), undefined);
  for (const changes of [
    { isCustomGame: true },
    { isSpectating: true },
    { gameId: 0 },
    { localPlayerCellId: -1 },
    { localPlayerCellId: 4 },
    { myTeam: [draft.myTeam[1], draft.myTeam[1]] },
    { myTeam: [{ cellId: 0, assignedPosition: "fill" }] },
  ]) {
    assert.equal(localAssignment(encode({ ...draft, ...changes })), undefined);
  }
  assert.equal(localAssignment(Buffer.from("bad")), undefined);
});
test("do not count contradictory inferred jungle roles or leak an assignment to public history", async () => {
  assert.equal(laneOf(suspect, 420), undefined);
  assert.equal(laneOf({ ...suspect, spell1Id: 11 }, 420), "打野");
  assert.equal(laneOf({ ...suspect, assignedPosition: "Top" }, 440), "上单");
  assert.equal(laneOf({ ...suspect, teamPosition: "TOP" }, 420), "上单");
  assert.equal(
    laneOf({ ...suspect, individualPosition: "JUNGLE" }, 420),
    undefined,
  );
  assert.equal(laneOf(suspect, 450, "上单"), undefined);
  const pub = await readPages(
    async () => raw,
    20,
    "public",
    () => "上单",
  );
  assert.equal(pub?.games[0].lane, undefined);
  assert.equal(pub?.games[0].items, undefined);
});
test("champ select read is scoped to that phase and joined to the finished game by ID", async () => {
  let phase = "Lobby",
    reads = 0;
  const find = async () => ({ port: 32000, password: "test" });
  const root = async () => "test";
  const read: typeof readClient = async (_s, _ca, path) => {
    if (path === phaseRoute) return encode(phase);
    if (path === selectionRoute) {
      reads++;
      return encode(draft);
    }
    if (path === historyRoute) return raw;
    if (path.endsWith("/current-summoner"))
      return encode({ gameName: "测试", tagLine: "007", puuid: "fixture" });
    return null;
  };
  const book = positionBook();
  const profile = createProfileReader(find, root, read, book);
  await profile();
  assert.equal(reads, 0);
  phase = "ChampSelect";
  await profile();
  phase = "EndOfGame";
  const p = await profile();
  assert.equal(reads, 1);
  assert.ok(p.state === "connected");
  const result = await createHistoryReader(
    find,
    root,
    read,
    book.lane,
  )(p.player.id);
  assert.ok(result.status === 200);
  assert.equal(result.games[0].lane, "上单");
  assert.deepEqual(result.games[0].items, [3020]);
  assert.doesNotMatch(
    JSON.stringify(result),
    /112233|assignedPosition|localPlayerCellId/,
  );
});

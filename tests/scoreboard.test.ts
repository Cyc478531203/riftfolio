import test from "node:test";
import assert from "node:assert/strict";
import { teamOrder } from "../domain/history";
import { roles } from "../domain/champions";
import { laneOf, scoreboard } from "../lib/match-data";
import { loadout } from "../lib/equipment";
import { recentMatches } from "../scripts/league/history";
import { matchIndex } from "../scripts/league/matchIndex";

const stats = {
  kills: 1,
  deaths: 2,
  assists: 4,
  win: true,
  item0: 3053,
  item3: 3071,
  item6: 3340,
  roleBoundItem: 1220,
};
const game = {
  gameCreation: 9000,
  gameDuration: 1512,
  queueId: 420,
  gameType: "MATCHED_GAME",
};
test("LCU history reads quest rewards before inferred positions without leaking quest items", () => {
  const participant = {
    championId: 24,
    spell1Id: 4,
    spell2Id: 14,
    stats,
    timeline: { lane: "JUNGLE" },
  };
  const payload = {
    games: { games: [{ ...game, participants: [participant] }] },
  };
  const [row] = recentMatches(payload)!;
  assert.equal(row.lane, "上单");
  assert.deepEqual(row.items, [3053, 3071]);
  assert.equal(laneOf(participant, 420, "中单"), "中单");
  assert.equal(laneOf(participant, 450), undefined);
  assert.equal(laneOf({ item1: 2055, item2: 3006 }, 420), undefined);
  assert.equal(laneOf({ roleBoundItem: "1200" }, 420), undefined);
  assert.equal(laneOf({ roleBoundItem: 99999 }, 420), undefined);
  for (const set of [
    [1200, 1204, 1201, 1202, 1203],
    [1090, 1094, 1091, 1092, 1093],
    [1221, 1209, 1206, 3006, 2055],
  ]) {
    assert.deepEqual(
      set.map((id) => laneOf({ roleBoundItem: id }, 440)),
      roles,
    );
  }
});
test("equipment preserves empty slots, separates trinkets and filters invalid and quest IDs", () => {
  assert.deepEqual(
    loadout({
      ...stats,
      item1: -2,
      item2: "3047",
      item4: 100000,
      item5: 1204,
      roleBoundItem: 3006,
    }),
    { items: [3053, 0, 0, 3071, 0, 0, 3006], trinket: 3340 },
  );
  assert.deepEqual(loadout({ item6: 3364, roleBoundItem: 1206 }), {
    trinket: 3364,
  });
  assert.deepEqual(loadout({ item6: 0, item1: 0, roleBoundItem: 99999 }), {});
  assert.deepEqual(loadout({ item0: 2055, roleBoundItem: 2055 }), {
    items: [2055, 0, 0, 0, 0, 0],
  });
});
test("LCU and flat match-v5 scoreboards show both teams in position order with ten builds", () => {
  const tasks = [1206, 2055, 3047, 1220, 1209, 1204, 1201, 1200, 1203, 1202];
  for (const flat of [true, false]) {
    const participants = tasks.map((roleBoundItem, i) => {
      const player = { teamId: i < 5 ? 100 : 200, championId: 1 + i };
      const values = { ...stats, win: i < 5, roleBoundItem };
      return flat ? { ...player, ...values } : { ...player, stats: values };
    });
    const { players } = scoreboard({ ...game, participants })!;
    assert.ok(
      players.every((p) => p.trinket === 3340 && p.items?.[3] === 3071),
    );
    assert.equal(players[2].items?.at(6), 3047);
    assert.equal(players[1].items?.at(6), 2055);
    for (const side of ["blue", "red"] as const)
      assert.deepEqual(
        teamOrder(players, side).map((p) => p.lane),
        roles,
      );
    players[3].lane = undefined;
    assert.deepEqual(
      teamOrder(players, "blue").map((p) => p.champion),
      [4, 5, 1, 3, 2],
    );
    assert.equal(players[3].lane, undefined);
    players[1].lane = "上单";
    const ordered = teamOrder(players, "blue", players[3], "上单");
    assert.equal(ordered[0], players[3]);
    assert.equal(new Set(ordered).size, 5);
    assert.deepEqual(
      teamOrder(
        players.map((p) => ({ ...p, lane: undefined })),
        "red",
      ).map((p) => p.champion),
      [6, 7, 8, 9, 10],
    );
  }
});
test("detail index is scoped to viewer, target, time, page and champion, with a hard expiry", () => {
  let time = 10;
  const index = matchIndex(() => time);
  const game = {
    started: 9000,
    champion: 1,
    queue: 420,
    seconds: 1400,
    ...stats,
  };
  const me = index("a", "b");
  me.remember({ id: 234, game });
  assert.equal(me.find(game)?.id, 234);
  for (const other of [index("a"), index("a", "c"), index("b", "b")])
    assert.equal(other.find(game), undefined);
  for (const change of [{ page: 20 }, { started: 9010 }, { champion: 2 }])
    assert.equal(me.find({ ...game, ...change }), undefined);
  time += 120000;
  assert.equal(me.find(game), undefined);
});

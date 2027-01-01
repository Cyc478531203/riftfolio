import test from "node:test";
import assert from "node:assert/strict";
import { badges, follows, reconcile, watchKey } from "../domain/patchRead";
import type { Patch } from "../domain/patches";
import { summarizePreferences, noteKey } from "../domain/preferences";
import { recentMatches } from "../scripts/league/history";
import { currentRank } from "../scripts/league/rank";
import { createProfileReader } from "../scripts/league/profile";
import { rankRoute, phaseRoute } from "../scripts/league/client";

const patch: Patch = {
  version: "26.1",
  date: "2026-01-01",
  url: "",
  changes: [
    { group: "英雄", name: "瑞兹", details: ["法力 20 → 30"] },
    { group: "英雄", name: "霞", details: ["护甲 30 → 28"] },
  ],
};
const watched = { [watchKey(patch.changes[0])]: "1" };
const quiet = { unread: false, favorites: [] };

test("no decoration on a first visit, repeat poll, reorder or new bookmark", () => {
  const first = reconcile(null, [patch], {}, false);
  assert.deepEqual(badges(first, [patch]), quiet);
  const reordered = { ...patch, changes: patch.changes.toReversed() };
  assert.deepEqual(
    badges(reconcile(first, [reordered], watched, false), [patch]),
    quiet,
  );
  const unrelated = {
    ...patch,
    changes: [patch.changes[0], { ...patch.changes[1], details: ["新改动"] }],
  };
  assert.deepEqual(
    badges(reconcile(first, [unrelated], watched, false), [patch]),
    { unread: true, favorites: [] },
  );
});
test("an edited article and a later release have independent read and bookmark states", () => {
  const first = reconcile(null, [patch], watched, false);
  const ryze = {
    ...patch.changes[0],
    name: "符文法师 瑞兹",
    details: ["法力 20 → 40"],
  };
  assert.equal(follows(watched, ryze), true);
  assert.equal(follows({ "watch:瑞兹": "1" }, ryze), true);
  const edit = { ...patch, changes: [ryze] };
  const updated = reconcile(first, [edit], watched, false);
  assert.deepEqual(badges(updated, [edit]), {
    unread: true,
    favorites: ["26.1"],
  });
  const next = [{ ...edit, version: "26.2", date: "2026-01-15" }, edit];
  const opened = reconcile(updated, next, watched, true);
  assert.deepEqual(badges(opened, next), {
    unread: false,
    favorites: ["26.2", "26.1"],
  });
  const viewed = reconcile(opened, next, watched, true, "26.2");
  assert.deepEqual(badges(viewed, next), {
    unread: false,
    favorites: ["26.1"],
  });
  const cleared = reconcile(viewed, next, watched, true, "26.1");
  assert.deepEqual(
    badges(reconcile(cleared, next, watched, false), next),
    quiet,
  );
  assert.deepEqual(badges(reconcile(opened, next, {}, false), next), quiet);
});

const solo = {
  queueType: "RANKED_SOLO_5x5",
  tier: "DIAMOND",
  division: "II",
  leaguePoints: 0,
};
const flex = {
  ...solo,
  queueType: "RANKED_FLEX_SR",
  tier: "MASTER",
  leaguePoints: 109,
};
const raw = (data: unknown) => Buffer.from(JSON.stringify(data));
test("current solo rank has priority, with flex fallback, no historical or foreign rank", () => {
  assert.deepEqual(currentRank(raw({ queues: [flex, solo] })), {
    queue: "单双排",
    tier: "DIAMOND",
    division: "II",
    lp: 0,
  });
  assert.deepEqual(currentRank(raw({ queueMap: { RANKED_FLEX_SR: flex } })), {
    queue: "灵活组排",
    tier: "MASTER",
    division: "",
    lp: 109,
  });
  assert.equal(
    currentRank(
      raw({ queues: [{ ...solo, tier: "", previousSeasonEndTier: "GOLD" }] }),
    ),
    null,
  );
  assert.equal(
    currentRank(raw({ puuid: "other", queues: [solo] }), "mine"),
    undefined,
  );
  assert.equal(
    currentRank(raw({ queues: [{ ...solo, queueType: "RANKED_TFT" }] })),
    undefined,
  );
  assert.equal(currentRank(Buffer.from("{")), undefined);
});
test("rank cache is cleared on account switch and refreshes after game, a failure keeps profile usable", async () => {
  let id = "one",
    phase = "Lobby",
    ranks = 0;
  const profile = createProfileReader(
    async () => ({ port: 1, password: "fixture" }),
    async () => "test",
    async (_session, _ca, path) => {
      if (path === phaseRoute) return raw(phase);
      if (path === rankRoute) {
        ranks++;
        if (id === "two") throw new Error("not supported");
        return raw({ queues: [solo] });
      }
      return raw({ gameName: "测试", puuid: id });
    },
  );
  await profile();
  phase = "InProgress";
  await profile();
  assert.equal(ranks, 1);
  phase = "Lobby";
  await profile();
  assert.equal(ranks, 2);
  id = "two";
  const switched = await profile();
  assert.equal(ranks, 3);
  assert.ok(
    switched.state === "connected" && switched.player.ranked === undefined,
  );
});
const match = {
  gameCreation: 10000,
  gameDuration: 1250,
  gameType: "MATCHED_GAME",
  queueId: 420,
};
const participant = {
  championId: 1,
  timeline: { lane: "BOTTOM", role: "DUO_SUPPORT" },
  stats: {
    win: true,
    kills: 2,
    deaths: 3,
    assists: 8,
    perk0: 8112,
    item0: 3020,
    item1: 3020,
    item2: 0,
    item6: 3363,
  },
};
function history(rows: unknown[], target?: string) {
  return recentMatches(
    { games: { games: rows.map((p) => ({ ...match, participants: [p] })) } },
    target,
  )!;
}
test("personal data is lane-specific, ignores trinkets and counts an item once per game", () => {
  const rows = history([
    participant,
    { ...participant, teamPosition: "TOP" },
    { ...participant, timeline: { lane: "BOTTOM" } },
    { ...participant, championId: 2 },
  ]);
  const sample = summarizePreferences(rows, "Annie", "辅助");
  assert.equal(sample.games, 1);
  assert.deepEqual(sample.runes, [{ id: 8112, name: "电刑", count: 1 }]);
  assert.deepEqual(sample.items, [{ id: 3020, name: "法师之靴", count: 1 }]);
  assert.equal(rows[1].lane, "上单");
  assert.equal(rows[2].lane, undefined);
  const key = { champion: "Annie", lane: "上单", opponent: "" } as const;
  assert.notEqual(noteKey(key), noteKey({ ...key, lane: "辅助" }));
  assert.notEqual(noteKey(key), noteKey({ ...key, opponent: "Ryze" }));
});
test("only personal history includes builds, independent of lane or queue", () => {
  const other = history([participant], "other")[0];
  assert.equal(other.keystone, 8112);
  assert.equal(other.lane, "辅助");
  assert.equal(other.items, undefined);
  const aram = recentMatches({
    games: { games: [{ ...match, queueId: 450, participants: [participant] }] },
  })![0];
  assert.equal(aram.lane, undefined);
  assert.equal(aram.keystone, 8112);
  assert.equal(summarizePreferences([aram], "Annie", "辅助").games, 0);
  assert.deepEqual(aram.items, [3020, 3020]);
  assert.deepEqual(
    history([{ ...participant, timeline: {} }])[0].items,
    [3020, 3020],
  );
  const bad = history([
    {
      ...participant,
      stats: { ...participant.stats, item0: -1, item1: "3020", perk0: {} },
    },
  ])[0];
  assert.equal(bad.keystone, undefined);
  assert.equal(bad.items, undefined);
  assert.equal(bad.assists, 8);
});
test("personal rows show the extra role item, omit trinkets and never send items to a public query", () => {
  const completed = {
    ...participant,
    stats: {
      ...participant.stats,
      item0: 3031,
      item1: 3072,
      item2: 3094,
      item3: 3036,
      item4: 3508,
      item5: 6673,
      item6: 3363,
      roleBoundItem: 3006,
    },
  };
  const [row] = history([completed]);
  assert.deepEqual(row.items, [3031, 3072, 3094, 3036, 3508, 6673, 3006]);
  assert.equal(row.scoreboard, undefined);
  assert.equal(history([completed], "other")[0].items, undefined);
  assert.equal(summarizePreferences([row], "Annie", "辅助").games, 0);
});

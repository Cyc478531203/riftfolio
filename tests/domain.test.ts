import test from "node:test";
import assert from "node:assert/strict";
import { champions, hero, roles, pools, expandPool } from "../domain/champions";
import { byLane, demoGames, players } from "../domain/games";
import {
  select,
  sequence,
  teams,
  practice,
  suggest,
  assign,
  outlook,
} from "../domain/draft";
import { headlines, parseArticle } from "../domain/patches";

test("every role comparison uses two disjoint windows after filtering", () => {
  const games = demoGames(players[0]).reverse();
  for (const lane of roles) {
    const { current, previous } = byLane(games, lane, 20);
    assert.equal(current.length, 20);
    assert.equal(previous.length, 20);
    assert.ok([...current, ...previous].every((g) => g.role === lane));
    assert.ok(current.at(-1)!.playedAt > previous[0].playedAt);
    const onlyOtherRoles = games.filter((g) => g.role !== lane);
    assert.equal(byLane(onlyOtherRoles, lane, 20).current.length, 0);
  }
});
test("changes to support matches cannot change top lane results", () => {
  const games = demoGames(players[2]);
  const before = byLane(games, "上单", 30);
  const changed = games.map((g) =>
    g.role === "辅助" ? { ...g, cs: 99999, win: !g.win } : g,
  );
  assert.deepEqual(byLane(changed, "上单", 30), before);
});
test("every champion can be assigned, and pool suggestions expand the pool", () => {
  assert.ok(champions.every((h) => h.lanes.length));
  for (const role of roles) {
    assert.ok(pools[role].every((id) => !!hero[id]));
    const pool = pools[role].slice(0, 5);
    const { stretch, familiar } = expandPool(pool, role);
    assert.ok(!pool.includes(stretch.id) && !pool.includes(familiar.id));
    assert.notEqual(stretch.id, familiar.id);
  }
  assert.deepEqual(assign(["Galio", "Ahri"]), { 上单: "Galio", 中单: "Ahri" });
});
test("draft validation, alternative picks and completed lineups", () => {
  const before = practice.slice();
  const branch = select(before, "Nami");
  assert.equal(select(branch, "Nami"), branch);
  assert.equal(select(branch, before[0]), branch);
  assert.equal(select(branch, "invalid"), branch);
  assert.deepEqual(before, practice);
  assert.equal(sequence.length, 20);
  assert.ok(!suggest(branch, "red", []).some((r) => r.id === "Nami"));
  const completed = select(select(branch, "JarvanIV"), "Leona");
  const result = teams(completed);
  assert.equal(result.blue.length, 5);
  assert.equal(result.red.length, 5);
  assert.equal(result.bans.red.length, 5);
  assert.equal(select(completed, "Garen"), completed);
  assert.ok(outlook(completed).blueRate <= 100);
  assert.ok(suggest(completed, "blue", []).length === 0);
});
test("patch feed accepts only official articles, never evaluates JSONP", () => {
  const data = {
    data: {
      result: [
        "https://lol.qq.com/gicp/news/410/37104441.html",
        "https://example.org/test",
      ].map((url) => ({
        sTitle: "26.24 版本更新公告",
        sIdxTime: "2026-12-09 18:32:38",
        sRedirectURL: url,
      })),
    },
  };
  assert.equal(headlines("callback(" + JSON.stringify(data) + ")").length, 1);
  const parsed = parseArticle(
    "<h3>英雄</h3><h4><em>法师 瑞兹</em></h4><blockquote>省略</blockquote><p>Q<br/>55% &rarr; 60%</p>",
  );
  assert.deepEqual(parsed[0].details, ["Q", "55% → 60%"]);
});

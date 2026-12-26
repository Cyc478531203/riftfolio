import test from "node:test";
import assert from "node:assert/strict";
import { direction, affectedParts } from "../domain/direction";
import { patchChampion } from "../domain/patchChampion";
import { snapshots, parseArticle } from "../domain/patches";
import { byLane, demoGames, players } from "../domain/games";
import { hero, champions } from "../domain/champions";
import {
  simulateStrength,
  winRatesByDuration,
  advantageWindow,
} from "../domain/strength";

const classify = (...details: string[]) =>
  direction({ name: "示例", group: "英雄", details });
test("direction handles costs, cooldowns, level arrays and mixed scaling", () => {
  assert.equal(classify("冷却时间：15 → 17 / 16 / 15"), "削弱");
  assert.equal(classify("法力消耗：60 / 50 / 40 → 40"), "加强");
  assert.equal(classify("技能急速：15 → 20"), "加强");
  assert.equal(classify("攻击力：50 → 60", "生命值：500 → 450"), "混合");
  assert.equal(
    classify("伤害：20 / 30 (+40%法术强度) → 15 / 25 (+50%法术强度)"),
    "混合",
  );
  assert.equal(classify("伤害：50 / 60 → 50 / 60", "修复了说明文本"), "调整");
  assert.equal(classify("被动 - 说明", "新增施放效果"), "调整");
  assert.deepEqual(snapshots[0].changes.map(direction), [
    "加强",
    "削弱",
    "削弱",
    "削弱",
    "削弱",
    "削弱",
    "加强",
  ]);
  assert.equal(direction(snapshots[1].changes[1]), "削弱");
});
test("patch summaries preserve underlying details", () => {
  const [c] = parseArticle(
    "<h3>英雄</h3><h4>示例</h4><p>基础属性</p><p>护甲：42 → 38</p><p>Q - 回响</p><p>冷却时间：7 → 8</p>",
  );
  assert.equal(affectedParts(c), "基础属性 · Q");
  assert.equal(direction(c), "削弱");
  assert.equal(c.details.length, 4);
});
const games = demoGames(players[0]);
const mid = byLane(games, "中单", 20).current;
test("the five-minute comparison highlights sustained leads and never forces an advantage", () => {
  const flat = Array(9).fill(65);
  assert.equal(advantageWindow(flat, flat), null);
  assert.equal(advantageWindow(flat, Array(9).fill(80)), null);
  const best = advantageWindow([84, 57, 60, 70, 70, 70, 70, 70, 70], flat);
  assert.deepEqual(best, { start: 3, end: 8, lead: 5 });
});
test("duration buckets have disjoint boundaries and preserve zero wins", () => {
  const set = [24, 25, 29, 30, 34, 35].map((minutes, i) => ({
    ...mid[i],
    minutes,
    win: i % 2 === 1,
  }));
  const bins = winRatesByDuration(set);
  assert.deepEqual(
    bins.map((b) => b.total),
    [1, 2, 2, 1],
  );
  assert.deepEqual(
    bins.map((b) => b.rate),
    [0, 50, 50, 100],
  );
  assert.ok(winRatesByDuration([]).every((b) => b.rate === null));
});
test("item timing uses only the same champion and role and falls back for missing purchases", () => {
  const m = mid[0];
  const at = (minute: number) => ({
    ...m,
    purchases: m.purchases
      .slice(0, 3)
      .map((p, i) => (i === 2 ? { ...p, minute } : p)),
  });
  const sample = [
    at(11),
    at(13),
    at(19),
    { ...at(8), role: "辅助" as const },
    { ...at(7), champ: "Yasuo" },
  ];
  const model = simulateStrength(hero[m.champ], "中单", sample);
  assert.deepEqual(
    model.items.map((i) => [i.minute, i.measured]),
    [
      [13, true],
      [20, false],
      [27, false],
    ],
  );
  assert.ok(
    model.values[6] > model.values[5] && model.values[6] > model.values[7],
  );
  assert.notDeepEqual(
    model.values,
    simulateStrength(hero[m.champ], "中单", [at(11)]).values,
  );
});
test("minute curves are deterministic, bounded and distinct across profiles", () => {
  for (const h of champions)
    for (const role of h.lanes) {
      const one = simulateStrength(h, role);
      assert.equal(one.values.length, 41);
      assert.ok(one.values.every((v) => v >= 0 && v <= 100));
      assert.deepEqual(one, simulateStrength(h, role));
    }
  const early = simulateStrength(hero.LeeSin, "打野").values;
  const late = simulateStrength(hero.Kayle, "上单").values;
  assert.ok(early[5] > late[5] && early[35] < late[35]);
});
test("article matching rejects substrings and accepts cached HTML entities", () => {
  const entry = (name: string, group = "英雄") =>
    patchChampion({ name, group, details: [] })?.id;
  assert.equal(entry("灰烬驱魔人 洛克"), "Locke");
  assert.equal(entry("瑞兹"), "Ryze");
  assert.equal(entry("符文法师 瑞兹"), "Ryze");
  assert.equal(entry("铸星龙王 奥瑞利安&middot;索尔"), "AurelionSol");
  assert.equal(entry("易", "装备"), undefined);
});

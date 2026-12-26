import { champions, hero, roles, type Role } from "./champions";
import type { Game } from "./games";

export type Side = "blue" | "red";
export type Step = { side: Side; kind: "pick" | "ban" };
export const sequence: Step[] = [
  ...steps("BRBRBR", "ban"),
  ...steps("BRRBBR", "pick"),
  ...steps("RBRB", "ban"),
  ...steps("RBBR", "pick"),
];
function steps(order: string, kind: Step["kind"]): Step[] {
  return [...order].map((s) => ({ side: s === "B" ? "blue" : "red", kind }));
}
export function teams(actions: string[]) {
  const state: { blue: string[]; red: string[]; bans: Record<Side, string[]> } =
    { blue: [], red: [], bans: { blue: [], red: [] } };
  actions.forEach((id, i) => {
    const step = sequence[i];
    if (step.kind === "ban") state.bans[step.side].push(id);
    else state[step.side].push(id);
  });
  return state;
}
export function select(actions: string[], id: string) {
  if (
    !champions.some((h) => h.id === id) ||
    actions.includes(id) ||
    actions.length >= sequence.length
  )
    return actions;
  return [...actions, id];
}

// Find the most complete assignment instead of locking a flexible pick to one lane.
export function assign(ids: string[]) {
  let best: Partial<Record<Role, string>> = {};
  function visit(index: number, mapping: Partial<Record<Role, string>>) {
    if (index === ids.length) {
      if (Object.keys(mapping).length > Object.keys(best).length)
        best = mapping;
      return;
    }
    const id = ids[index];
    for (const role of hero[id].lanes)
      if (!mapping[role]) visit(index + 1, { ...mapping, [role]: id });
    visit(index + 1, mapping);
  }
  visit(0, {});
  return best;
}
export function inspect(ids: string[]) {
  const list = ids.map((id) => hero[id]);
  const traits = new Set(list.flatMap((h) => h.traits));
  const ap = list.filter((h) => h.ap).length;
  const needs = ["前排", "开团", "保护", "持续输出"].filter(
    (tag) => !traits.has(tag),
  );
  if (list.length >= 3 && (ap === 0 || ap === list.length))
    needs.push(ap ? "物理输出" : "法术输出");
  const filled = Object.keys(assign(ids)).length;
  const growth = [0, 1, 2, 3, 4, 5].map((i) =>
    Math.round(
      list.reduce((sum, h) => sum + h.growth[i], 0) / (list.length || 1),
    ),
  );
  const score =
    filled * 5 +
    (4 - needs.length) * 4 +
    (traits.has("消耗") ? 2 : 0) +
    Math.min(ap, ids.length - ap) * 2;
  return { traits, needs, score, growth, filled };
}
export function suggest(actions: string[], side: Side, history: Game[]) {
  const current = teams(actions);
  const mine = current[side];
  const theirs = current[side === "blue" ? "red" : "blue"];
  if (mine.length === 5) return [];
  const base = inspect(mine);
  const threats = inspect(theirs).traits;
  return champions
    .filter((h) => !actions.includes(h.id))
    .map((h) => {
      const lanes = assign([...mine, h.id]);
      const role = roles.find((r) => lanes[r] === h.id);
      const opens = Object.keys(lanes).length > base.filled;
      const complements = base.needs.filter(
        (t) =>
          h.traits.includes(t) || (h.ap ? t === "法术输出" : t === "物理输出"),
      );
      const experience =
        side === "blue"
          ? history.filter((m) => m.champ === h.id && m.role === role).length
          : 0;
      const response =
        threats.has("突进") && h.traits.includes("保护")
          ? "保护后排应对突进"
          : threats.has("消耗") && h.traits.includes("开团")
            ? "先手应对消耗"
            : threats.has("前排") && h.traits.includes("持续输出")
              ? "持续处理前排"
              : "";
      const synergy =
        base.traits.has("开团") && h.traits.includes("爆发") ? "衔接先手" : "";
      const reasons = [
        opens ? role : "位置重叠",
        ...complements,
        response,
        synergy,
        experience ? experience + " 场经验" : "",
      ].filter(Boolean);
      const score =
        Number(opens) * 20 +
        complements.length * 3 +
        Math.min(6, experience / 2) +
        Number(!!response) * 4 +
        Number(!!synergy) * 2 +
        h.lanes.length * 0.25;
      return { id: h.id, score, reasons };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 3);
}
export function outlook(actions: string[]) {
  const { blue, red } = teams(actions);
  const a = inspect(blue),
    b = inspect(red);
  const blueRate = 50 + Math.round(20 * Math.tanh((a.score - b.score) / 30));
  return { blue: a, red: b, blueRate };
}
export const practice = [
  "Akali",
  "Varus",
  "Poppy",
  "Rumble",
  "Nocturne",
  "Lulu",
  "Ahri",
  "Xayah",
  "Vi",
  "Jinx",
  "Ornn",
  "Renekton",
  "LeeSin",
  "Rakan",
  "Thresh",
  "Braum",
  "Orianna",
];

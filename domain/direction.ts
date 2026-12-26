import type { Change } from "./patches";

export const directions = ["加强", "削弱", "混合", "调整"] as const;
export type Direction = (typeof directions)[number];

const lowerIsBetter =
  /冷却(?!缩减|返还)|充能时间|种子充能|消耗|费用|总价|合成价格|购买价格|承受伤害|受到的?伤害|施法延迟|前摇/;
const higherIsBetter =
  /伤害|系数|攻击|攻速|法术强度|法强|射程|移速|移动速度|生命|法力|能量|护甲|抗性|魔抗|回复|护盾|治疗|急速|穿甲|穿透|减速|眩晕|禁锢|持续时间|时长|收益率|效能|减免|返还|缩减/;
const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);

// Compare every rank and ratio, not just the first differing number.
function signs(line: string, skill: boolean): number[] {
  if (/BUG|修复|说明文本|伤害计算/i.test(line)) return [];
  const [before, after, extra] = line.split("→");
  if (extra !== undefined) return [];
  const attribute = before.split(/[：:]/)[0];
  const cost =
    lowerIsBetter.test(attribute) ||
    (skill && /^(法力值|能量)$/.test(attribute));
  if (
    !cost &&
    !higherIsBetter.test(attribute) &&
    !(/总攻击力/.test(before) && /总攻击力/.test(after ?? ""))
  )
    return [];
  const factor = cost ? -1 : 1;
  if (after === undefined) {
    const verb = line.match(/(降低|减少|缩短|提高|提升|增加|延长)\s*\d/);
    return verb ? [factor * (/降低|减少|缩短/.test(verb[1]) ? -1 : 1)] : [];
  }
  const left = before.split(/[：:]/).at(-1)!;
  if (after.trim() === "无限" && attribute.includes("持续时间"))
    return [factor];
  let a = numbers(left),
    b = numbers(after);
  if (!a.length || !b.length) return [];
  // Rank series can collapse to a fixed cost or the reverse.
  if (a.length !== b.length) {
    if (a.length === 1 && after.includes("/")) a = b.map(() => a[0]);
    else if (b.length === 1 && left.includes("/")) b = a.map(() => b[0]);
    else return [];
  }
  return a.map((v, i) => Math.sign(b[i] - v) * factor);
}

export function direction(change: Change): Direction {
  const result = new Set<number>();
  let skill = false;
  for (const line of change.details) {
    if (/^[QWER]\s*[-–]/.test(line)) skill = true;
    if (/^基础属性/.test(line)) skill = false;
    for (const sign of signs(line, skill)) if (sign) result.add(sign);
  }
  if (result.size > 1) return "混合";
  if (result.has(1)) return "加强";
  if (result.has(-1)) return "削弱";
  return "调整";
}

export function affectedParts(change: Change) {
  const parts = change.details.flatMap((line) => {
    const section = line.match(/^(基础属性|被动|[QWER])(?:\s*[-–]|\s|$)/)?.[1];
    return section ? [section] : [];
  });
  return [...new Set(parts)].join(" · ") || change.group;
}

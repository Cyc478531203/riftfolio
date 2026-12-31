export const tiers = {
  IRON: "坚韧黑铁",
  BRONZE: "英勇黄铜",
  SILVER: "不屈白银",
  GOLD: "荣耀黄金",
  PLATINUM: "华贵铂金",
  EMERALD: "流光翡翠",
  DIAMOND: "璀璨钻石",
  MASTER: "超凡大师",
  GRANDMASTER: "傲世宗师",
  CHALLENGER: "最强王者",
};
export type Tier = keyof typeof tiers;
export type Ranked = {
  queue: "单双排" | "灵活组排";
  tier: Tier;
  division: string;
  lp: number | null;
};

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && Object.hasOwn(tiers, value);
}
export type RankedQueues = { solo?: Ranked | null; flex?: Ranked | null };

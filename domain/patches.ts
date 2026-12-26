export type Change = { name: string; group: string; details: string[] };
export type Patch = {
  version: string;
  date: string;
  url: string;
  changes: Change[];
};
export const newsUrl =
  "https://apps.game.qq.com/cmc/zmMcnTargetContentList?r0=jsonp&page=1&num=50&target=24&source=web_pc";
export function headlines(raw: string): Omit<Patch, "changes">[] {
  const data = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1))
    .data.result;
  return data.flatMap((post: Record<string, string>) => {
    const version = post.sTitle
      ?.replace(/\s/g, "")
      .match(/^(\d+\.\d+)版本更新公告/)?.[1];
    const url = post.sRedirectURL;
    if (
      !version ||
      !/^https:\/\/lol\.qq\.com\/gicp\/news\/\d+\/\d+\.html$/.test(url)
    )
      return [];
    return [{ version, date: post.sIdxTime.slice(0, 10), url }];
  });
}
function plain(html: string) {
  return html
    .replace(/<br\b[^>]*>|<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|emsp|ensp);/gi, " ")
    .replace(/&rarr;/gi, "→")
    .replace(/&times;/gi, "×")
    .replace(/&middot;/gi, "·")
    .replace(/&amp;/g, "&")
    .replace(/&[lr]dquo;/g, '"')
    .trim();
}
export function parseArticle(raw: string) {
  const changes: Change[] = [];
  for (const section of raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/<h3\b[^>]*>/i)
    .slice(1)) {
    const group = plain(section.split(/<\/h3>/i)[0]);
    if (
      !/英雄|装备|符文|系统|召唤师技能/.test(group) ||
      /大乱斗|极地|海克斯大乱斗|竞技场|极限|皮肤/.test(group)
    )
      continue;
    for (const entry of section.split(/<h4\b[^>]*>/i).slice(1)) {
      const [header, body] = entry.split(/<\/h4>/i);
      if (!body) continue;
      const name = plain(header).replace(/\s+/g, " ");
      const details = plain(
        body.replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote>/gi, ""),
      )
        .split(/\n/)
        .map((s) => s.trim())
        .filter((s) => s && s.length < 180)
        .slice(0, 18);
      if (name && name.length < 40 && details.length)
        changes.push({ name, group, details });
    }
  }
  return changes;
}
export const snapshots: Patch[] = [
  {
    version: "26.24",
    date: "2026-12-09",
    url: "https://lol.qq.com/gicp/news/410/37104441.html",
    changes: [
      {
        name: "瑞兹",
        group: "英雄",
        details: ["Q 法强系数 55% → 60%", "E 法强系数 50% → 60%"],
      },
      { name: "霞", group: "英雄", details: ["成长攻击力 3.5 → 3"] },
      { name: "蕾欧娜", group: "英雄", details: ["护甲 43 → 38"] },
      {
        name: "德莱厄斯",
        group: "英雄",
        details: ["被动每层额外攻击力系数 30% → 25%"],
      },
      { name: "卡莎", group: "英雄", details: ["Q 基础伤害各等级降低 5"] },
      { name: "艾克", group: "英雄", details: ["成长法力 70 → 60"] },
      { name: "冰脉护手", group: "装备", details: ["技能急速 15 → 20"] },
    ],
  },
  {
    version: "26.23",
    date: "2026-11-18",
    url: "https://lol.qq.com/gicp/news/410/37102797.html",
    changes: [
      { name: "阿兹尔", group: "英雄", details: ["射程 525 → 550"] },
      { name: "辛德拉", group: "英雄", details: ["E 法力消耗 50 → 60"] },
      { name: "乐芙兰", group: "英雄", details: ["Q 法强系数 40% → 35%"] },
    ],
  },
  {
    version: "26.22",
    date: "2026-11-04",
    url: "https://lol.qq.com/gicp/news/410/37101296.html",
    changes: [
      { name: "亚索", group: "英雄", details: ["Q 总攻击力系数 105% → 100%"] },
      { name: "维克托", group: "英雄", details: ["成长生命 100 → 105"] },
      { name: "锤石", group: "英雄", details: ["基础攻击力 56 → 54"] },
      { name: "霸王血铠", group: "装备", details: ["攻击力 30 → 40"] },
    ],
  },
];

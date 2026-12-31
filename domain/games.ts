import type { Ranked, RankedQueues } from "./rank";
import { hero, pools, roles, type Role } from "./champions";

export const players = [
  {
    id: "wind",
    name: "风起长林",
    tag: "10001",
    rank: "璀璨钻石 II",
    lp: 76,
    icon: "Yasuo",
    level: 268,
    main: "中单",
  },
  {
    id: "mist",
    name: "青雾",
    tag: "01234",
    rank: "流光翡翠 I",
    lp: 53,
    icon: "Fiora",
    level: 192,
    main: "上单",
  },
  {
    id: "moon",
    name: "晚风听月",
    tag: "31007",
    rank: "璀璨钻石 III",
    lp: 30,
    icon: "Kaisa",
    level: 310,
    main: "下路",
  },
  {
    id: "tide",
    name: "潮汐回声",
    tag: "50086",
    rank: "超凡大师",
    lp: 112,
    icon: "Nami",
    level: 351,
    main: "辅助",
  },
] as const;
export type DemoPlayer = (typeof players)[number];
export type LocalPlayer = {
  id: string;
  name: string;
  tag: string;
  level: number | null;
  profileIconId: number | null;
  avatar: string | null;
  ranked?: Ranked | null;
  ranks?: RankedQueues;
};
export type Player = DemoPlayer | LocalPlayer;
export function isLocalPlayer(p: Player): p is LocalPlayer {
  return "profileIconId" in p;
}
export const items: Record<number, string> = {
  1056: "多兰之戒",
  1055: "多兰之刃",
  3865: "云游图鉴",
  1102: "风行狐幼体",
  3020: "法师之靴",
  3006: "狂战士胫甲",
  3047: "铁板靴",
  3158: "明朗之靴",
  3089: "灭世者的死亡之帽",
  6655: "卢登的伙伴",
  3118: "黯炎火炬",
  3157: "中娅沙漏",
  4645: "影焰",
  3135: "虚空之杖",
  3115: "纳什之牙",
  3031: "无尽之刃",
  3036: "多米尼克领主的致意",
  3094: "疾射火炮",
  3153: "破败王者之刃",
  6672: "海妖杀手",
  6673: "不朽盾弓",
  3072: "饮血剑",
  3078: "三相之力",
  6631: "挺进破坏者",
  3071: "黑色切割者",
  3053: "斯特拉克的挑战护手",
  6333: "死亡之舞",
  3026: "守护天使",
  3107: "救赎",
  3504: "炽热香炉",
  3190: "钢铁烈阳之匣",
  3109: "骑士之誓",
  3050: "基克的聚合",
  3068: "日炎圣盾",
  6662: "冰脉护手",
  3075: "荆棘之甲",
};
export const keystones: Record<string, string> = {
  电刑: "Domination/Electrocute/Electrocute",
  召唤艾黎: "Sorcery/SummonAery/SummonAery",
  奥术彗星: "Sorcery/ArcaneComet/ArcaneComet",
  征服者: "Precision/Conqueror/Conqueror",
  强攻: "Precision/PressTheAttack/PressTheAttack",
  迅捷步法: "Precision/FleetFootwork/FleetFootwork",
  余震: "Resolve/VeteranAftershock/VeteranAftershock",
  守护者: "Resolve/Guardian/Guardian",
  不灭之握: "Resolve/GraspOfTheUndying/GraspOfTheUndying",
};
const runeSets: Record<string, string[]> = {
  电刑: [
    "主宰",
    "猛然冲击",
    "第六感",
    "终极猎人",
    "巫术",
    "法力流系带",
    "超然",
  ],
  召唤艾黎: [
    "巫术",
    "法力流系带",
    "超然",
    "焦灼",
    "启迪",
    "饼干配送",
    "星界洞悉",
  ],
  奥术彗星: [
    "巫术",
    "法力流系带",
    "超然",
    "风暴聚集",
    "启迪",
    "神奇之鞋",
    "星界洞悉",
  ],
  征服者: [
    "精密",
    "凯旋",
    "传说：欢欣",
    "坚毅不倒",
    "坚决",
    "复苏之风",
    "过度生长",
  ],
  强攻: [
    "精密",
    "凯旋",
    "传说：血统",
    "致命一击",
    "启迪",
    "神奇之鞋",
    "饼干配送",
  ],
  迅捷步法: [
    "精密",
    "吸收生命",
    "传说：欢欣",
    "致命一击",
    "坚决",
    "骸骨镀层",
    "过度生长",
  ],
  余震: [
    "坚决",
    "生命源泉",
    "骸骨镀层",
    "坚定",
    "启迪",
    "海克斯科技闪现罗网",
    "星界洞悉",
  ],
  守护者: [
    "坚决",
    "生命源泉",
    "骸骨镀层",
    "复苏",
    "巫术",
    "法力流系带",
    "超然",
  ],
  不灭之握: [
    "坚决",
    "爆破",
    "复苏之风",
    "过度生长",
    "精密",
    "凯旋",
    "坚毅不倒",
  ],
};
function build(id: string, role: Role, variant: boolean) {
  const champ = hero[id];
  if (role === "辅助")
    return {
      rune: variant ? "守护者" : "余震",
      gear: variant
        ? [3865, 3158, 3107, 3504, 3190]
        : [3865, 3047, 3190, 3109, 3050],
    };
  if (champ.classes[0] === "tank")
    return {
      rune: "不灭之握",
      gear: [1055, 3047, variant ? 6662 : 3068, 3075, 3053, 3109],
    };
  if (champ.ap)
    return {
      rune: variant
        ? "奥术彗星"
        : champ.traits.includes("爆发")
          ? "电刑"
          : "召唤艾黎",
      gear: [1056, 3020, variant ? 3118 : 6655, 4645, 3157, 3089, 3135],
    };
  if (role === "下路" || ["Yasuo", "Yone"].includes(id))
    return {
      rune: variant ? "迅捷步法" : role === "下路" ? "强攻" : "征服者",
      gear: [1055, 3006, variant ? 3153 : 6672, 3031, 6673, 3072, 3036],
    };
  return {
    rune: variant ? "强攻" : "征服者",
    gear: [1055, 3047, variant ? 6631 : 3078, 3071, 3053, 6333, 3026],
  };
}

// Deterministic match feed for testing the login adapter without account credentials.
export function demoGames(player: DemoPlayer) {
  let seed = player.level;
  const sample = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const int = (max: number) => Math.floor(sample() * max);
  const order = [player.main, ...roles.filter((r) => r !== player.main)];
  return order.flatMap((role, laneIndex) =>
    Array.from({ length: 60 }, (_, i) => {
      const rolePool = pools[role];
      const favorite =
        role === "中单"
          ? ["Ahri", "Yasuo", "Syndra", "Orianna", "Akali"]
          : rolePool.slice(0, 5);
      const index = [
        0, 1, 0, 2, 1, 3, 0, 4, 2, 0, 1, 0, 3, 2, 4, 1, 0, 3, 2, 1,
      ][i % 20];
      const champ = favorite[index];
      const enemy = rolePool[5 + int(5)];
      const win = (i + index + laneIndex + player.level) % 7 < (i < 20 ? 4 : 3);
      const minutes = 22 + int(18);
      const variant = sample() < 0.42;
      const { rune, gear } = build(champ, role, variant);
      const times = [
        0,
        5 + int(3),
        11 + int(4),
        18 + int(4),
        24 + int(4),
        30 + int(3),
        35 + int(4),
      ];
      const purchases = gear
        .map((item, n) => ({
          item: role === "打野" && !n ? 1102 : item,
          minute: times[n],
        }))
        .filter((t) => t.minute < minutes);
      const buddy = (players.indexOf(player) + 1) % players.length;
      const assists = int(10) + 3 + (role === "辅助" ? 8 : 0);
      const deaths = 1 + int(win ? 5 : 8);
      const kills = int(win ? 10 : 6) + (role === "辅助" ? 0 : 3);
      const cs = Math.round(
        minutes *
          (role === "辅助"
            ? 1 + sample() * 0.8
            : 5.4 + sample() * 3 + (i < 20 ? 0.6 : 0)),
      );
      return {
        id: player.id + "-" + laneIndex + "-" + String(i).padStart(2, "0"),
        role,
        champ,
        enemy,
        win,
        minutes,
        kills,
        deaths,
        assists,
        cs,
        patch: i < 10 ? "26.24" : i < 35 ? "26.23" : "26.22",
        playedAt:
          Date.UTC(2026, 11, 14, 4) - (i * 18 + laneIndex * 3) * 3600000,
        rune,
        runes: runeSets[rune],
        purchases,
        gear: purchases.slice(1).map((p) => p.item),
        dmg: Math.round((role === "辅助" ? 220 : 490) * minutes + int(9300)),
        vision: Math.round(minutes * (role === "辅助" ? 2.4 : 0.7) + int(18)),
        kp: 37 + int(43) + (role === "辅助" ? 9 : 0),
        gold10: int(1700) - 800 + (win ? 180 : -120),
        cs10: int(32) - 15,
        party: i % 4 === 1 ? players[buddy].name : null,
      };
    }),
  );
}
export type Game = ReturnType<typeof demoGames>[number];
export const avg = (games: Game[], value: (m: Game) => number) =>
  games.reduce((sum, m) => sum + value(m), 0) / (games.length || 1);
export const wr = (games: Game[]) =>
  Math.round(avg(games, (m) => Number(m.win)) * 100);
export function byLane(matches: Game[], role: Role, count: number) {
  const onRole = matches
    .filter((m) => m.role === role)
    .sort((a, b) => b.playedAt - a.playedAt);
  return {
    current: onRole.slice(0, count),
    previous: onRole.slice(count, count * 2),
  };
}
export function groupBy(games: Game[], key: (game: Game) => string) {
  const groups = new Map<string, Game[]>();
  for (const game of games) {
    const id = key(game);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(game);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}
export const kda = (m: Game) => (m.kills + m.assists) / Math.max(m.deaths, 1);

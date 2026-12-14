import roster from "./roster.json";

export const roles = ["上单", "打野", "中单", "下路", "辅助"] as const;
export type Role = (typeof roles)[number];

// A champion can remain eligible in several lanes until the last pick.
const lanePools: Record<Role, string> = {
  上单: "Aatrox Fiora Jax Ornn Gwen Darius Ambessa Galio Olaf Urgot Vladimir Kayle Sion Teemo Warwick Tryndamere Singed Chogath DrMundo Irelia Gangplank Trundle Malphite Renekton MonkeyKing Vayne Rumble Nasus Poppy Gragas Pantheon Mordekaiser Yorick Akali Kennen Garen Riven Shen Volibear Rengar Jayce Quinn Gnar Zac Yasuo Camille TahmKench Kled Illaoi Yone Sett Aurora KSante Zaahen Heimerdinger Ryze",
  打野: "LeeSin Viego JarvanIV Vi Lillia XinZhao Nidalee Olaf FiddleSticks MasterYi Warwick Nunu Evelynn Karthus Amumu Rammus Shaco Trundle Nocturne Maokai Elise MonkeyKing Brand Skarner Udyr Poppy Gragas Shyvana Graves Volibear Rengar Sejuani Hecarim Khazix Diana Kayn Zac Taliyah Belveth Kindred Briar Ekko RekSai Ivern Sylas Naafiri Talon Zed Zaahen",
  中单: "Ahri Yasuo Syndra Orianna Akali Viktor Ryze Annie Galio TwistedFate Leblanc Vladimir Tristana Zilean Anivia Kassadin Irelia Corki Veigar Swain Katarina Malphite Cassiopeia Heimerdinger Gragas Pantheon Kennen Malzahar Talon Lux Xerath Fizz Ziggs Jayce Lissandra Diana AurelionSol Zoe Velkoz Taliyah Akshan Zed Ekko Qiyana Azir Sylas Neeko Vex Yone Mel Locke Aurora Hwei Naafiri Smolder",
  下路: "Kaisa Jinx Ezreal Xayah Jhin Caitlyn Ashe Sivir Tristana MissFortune Twitch Corki Swain Vayne KogMaw Varus Ziggs Draven Seraphine Yasuo Zeri Senna Lucian Samira Kalista Aphelios Yunara Nilah Smolder",
  辅助: "Thresh Nautilus Nami Rakan Lulu Leona Braum Annie Galio Alistar Soraka Ashe Morgana Zilean Sona Janna Karma Taric Swain Blitzcrank Maokai Brand Poppy Pantheon Shen Lux Xerath Zyra Seraphine Velkoz TahmKench Senna Yuumi Bard Neeko Rell Pyke Renata Milio Hwei",
};

export const pools = Object.fromEntries(
  roles.map((role) => [role, lanePools[role].split(" ")]),
) as Record<Role, string[]>;
const tags = {
  开团: "Malphite Leona Nautilus Amumu JarvanIV Rakan Sejuani Ornn Maokai Vi Alistar Rell Ashe Zac Yone Galio Blitzcrank Thresh Kennen Gragas Neeko Lissandra Skarner Sion Gnar Hecarim Rumble Annie",
  保护: "Braum Lulu Thresh Nami Janna Karma Orianna Soraka Galio Renata Milio Poppy Rakan Taric Sona Shen TahmKench Rell Zilean Morgana Seraphine Lux Yuumi Ivern",
  消耗: "Ezreal Jayce Syndra Viktor Orianna Ziggs Hwei Zoe Xerath Lux Caitlyn Varus Ahri Jhin Karma Teemo Velkoz Nidalee Mel Seraphine",
  爆发: "Ahri Akali Syndra Zed Katarina Fizz Annie Talon Diana Leblanc Ekko Qiyana Kaisa Zoe Vex Veigar Rengar Evelynn Khazix",
  单带: "Fiora Gwen Jax Camille Tryndamere Irelia Nasus Yorick Trundle Yone Yasuo Garen Sett Olaf",
  突进: "Yasuo Yone Ahri Akali Zed Viego Vi JarvanIV Irelia Camille Riven LeeSin Kaisa Aatrox Rakan Jax Diana XinZhao Lucian",
  后期: "Jinx Aphelios Kaisa KogMaw Kassadin Kayle Vladimir Viktor Ryze Ornn Veigar AurelionSol Nasus Smolder Vayne Azir Sona Syndra Gwen Jax Fiora MasterYi Zeri",
  前期: "LeeSin JarvanIV XinZhao Draven Renekton Pantheon Darius Leblanc Elise Lucian Caitlyn Nautilus Olaf Leona Pyke Nidalee",
};
const magic =
  "Gwen Rumble Gragas Malphite Kennen Akali Diana Sylas Evelynn Mordekaiser Amumu Ekko Lillia Fizz Leona Nautilus Ornn Sejuani Zac Galio".split(
    " ",
  );
const physical = "Jayce Yasuo Yone Zed Akshan Naafiri Talon Corki Qiyana".split(
  " ",
);
export const champions = roster.map((h) => {
  const traits = Object.entries(tags)
    .filter(([, list]) => list.split(" ").includes(h.id))
    .map(([tag]) => tag);
  if (h.classes.includes("tank")) traits.push("前排");
  if (h.classes.includes("marksman")) traits.push("持续输出");
  if (h.classes.includes("fighter")) traits.push("近战");
  if (!traits.length)
    traits.push(h.classes.includes("mage") ? "法术输出" : "游走");
  const ap =
    magic.includes(h.id) ||
    (h.classes.includes("mage") &&
      !physical.includes(h.id) &&
      !h.classes.includes("marksman"));
  const lanes = roles.filter((r) => pools[r].includes(h.id));
  const growth = traits.includes("后期")
    ? [37, 48, 65, 78, 88, 96]
    : traits.includes("前期")
      ? [78, 91, 87, 73, 62, 55]
      : [53, 68, 82, 86, 81, 77];
  return { ...h, lanes, traits, ap, growth };
});
export type Champion = (typeof champions)[number];
export const hero: Record<string, Champion> = Object.fromEntries(
  champions.map((h) => [h.id, h]),
);
export function searchHeroes(query: string, role?: Role) {
  return champions.filter(
    (h) =>
      (!role || h.lanes.includes(role)) &&
      h.aliases.toLowerCase().includes(query.trim().toLowerCase()),
  );
}

export function expandPool(ids: string[], role: Role) {
  const coverage = new Set(ids.flatMap((id) => hero[id].traits));
  const relevant = [
    "开团",
    "保护",
    "消耗",
    "爆发",
    "前排",
    "后期",
    "单带",
    "持续输出",
  ];
  const choices = pools[role]
    .filter((id) => !ids.includes(id))
    .map((id) => {
      const h = hero[id];
      const newTools = h.traits.filter(
        (t) => relevant.includes(t) && !coverage.has(t),
      );
      const shared = h.traits.filter((t) => coverage.has(t));
      const freshDamage = ids.every((old) => hero[old].ap !== h.ap);
      const fit = Math.max(
        0,
        ...ids.map((old) => {
          const common = h.traits.filter((t) =>
            hero[old].traits.includes(t),
          ).length;
          return common / new Set([...h.traits, ...hero[old].traits]).size;
        }),
      );
      return {
        id,
        newTools,
        shared,
        freshDamage,
        fit,
        benefit: newTools.length + Number(freshDamage),
      };
    });
  const stretch = choices.sort(
    (a, b) => b.benefit - a.benefit || b.fit - a.fit,
  )[0];
  const familiar = choices
    .filter((h) => h !== stretch)
    .sort((a, b) => b.fit - a.fit)[0];
  return { stretch, familiar, coverage: [...coverage] };
}

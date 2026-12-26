import type { Champion, Role } from "./champions";
import { wr, type Game } from "./games";

// An interpretable simulation, with no randomness and no inferred win probabilities.
// Minutes 0, 5, 10, ... 40. Each anchor is a baseline before level and item spikes.
const profiles = {
  pressure: [60, 72, 78, 74, 66, 60, 55, 51, 48],
  pick: [36, 47, 61, 69, 73, 67, 60, 54, 51],
  carry: [30, 35, 40, 49, 59, 68, 76, 81, 84],
  utility: [47, 53, 59, 62, 67, 69, 68, 68, 67],
  skirmish: [41, 55, 61, 67, 71, 69, 66, 64, 62],
};
type Spikes = [number, number, number];
// Champion-specific weights for level 6, 11 and 16 and each of the first three items.
const spikes: Record<string, [Spikes, Spikes]> = {
  Ahri: [
    [23, 14, 9],
    [12, 11, 8],
  ],
  Akali: [
    [24, 16, 12],
    [10, 14, 11],
  ],
  Syndra: [
    [12, 15, 11],
    [14, 12, 14],
  ],
  Orianna: [
    [11, 12, 12],
    [12, 13, 15],
  ],
  Yasuo: [
    [11, 8, 7],
    [14, 19, 10],
  ],
  Viktor: [
    [9, 11, 10],
    [13, 16, 15],
  ],
  Kayle: [
    [13, 21, 24],
    [7, 10, 10],
  ],
  Kassadin: [
    [11, 17, 24],
    [6, 10, 12],
  ],
  Kaisa: [
    [6, 9, 7],
    [17, 16, 13],
  ],
  Jinx: [
    [5, 5, 4],
    [10, 16, 18],
  ],
  LeeSin: [
    [16, 8, 5],
    [9, 7, 5],
  ],
  Aatrox: [
    [13, 13, 8],
    [15, 12, 8],
  ],
  Thresh: [
    [12, 7, 5],
    [8, 7, 6],
  ],
};
const levels: Record<Role, Spikes> = {
  上单: [6, 14, 25],
  中单: [6, 14, 25],
  打野: [7, 16, 27],
  下路: [8, 17, 28],
  辅助: [9, 19, 32],
};
function median(values: number[]) {
  if (!values.length) return null;
  const a = values.sort((x, y) => x - y);
  return Math.round(
    (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2,
  );
}

export function simulateStrength(
  h: Champion,
  role: Role,
  matches: Game[] = [],
) {
  const sample = matches.filter((g) => g.role === role && g.champ === h.id);
  const has = (tag: string) => h.traits.includes(tag);
  const early = has("前期"),
    late = has("后期");
  const engage = has("开团") || has("爆发");
  const sustained = has("持续输出") || has("单带");
  const base = early
    ? profiles.pressure
    : late
      ? profiles.carry
      : has("爆发")
        ? profiles.pick
        : has("保护") || has("前排")
          ? profiles.utility
          : profiles.skirmish;
  const [levelPower, itemPower] = spikes[h.id] ?? [
    engage ? [18, 12, 8] : early ? [12, 8, 5] : [9, 11, late ? 14 : 8],
    sustained ? [11, 16, 13] : has("保护") ? [8, 7, 6] : [13, 11, 9],
  ];
  const milestones = levels[role].map((minute, i) => ({
    minute,
    label: [6, 11, 16][i] + " 级",
    power: levelPower[i],
    measured: false,
  }));
  const items = [13, 20, 27].map((fallback, i) => {
    const at = median(
      sample.flatMap((g) =>
        g.purchases[i + 2] ? [g.purchases[i + 2].minute] : [],
      ),
    );
    return {
      minute: at ?? fallback,
      label: ["首件", "两件套", "三件套"][i],
      power: itemPower[i],
      measured: at !== null,
    };
  });
  const events = [...milestones, ...items].sort((a, b) => a.minute - b.minute);
  const values = Array.from({ length: 41 }, (_, m) => {
    const i = Math.min(Math.floor(m / 5), base.length - 2);
    const value = base[i] + ((base[i + 1] - base[i]) * (m - i * 5)) / 5;
    // A temporary advantage fades as the rest of the lobby catches up.
    const bonus = events.reduce((total, event) => {
      const elapsed = m - event.minute;
      return (
        total + (elapsed < 0 ? 0 : event.power * Math.exp(-elapsed / 2.25))
      );
    }, 0);
    return Math.min(100, Math.round(value + bonus));
  });
  return { values, events, items };
}

// Average the gap over a five-minute window so a single spike can't decide the comparison.
export function advantageWindow(values: number[], other: number[]) {
  let best: { start: number; end: number; lead: number } | null = null;
  for (
    let start = 0;
    start + 5 < Math.min(values.length, other.length);
    start++
  ) {
    let lead = 0;
    for (let m = start; m < start + 5; m++) {
      lead += (values[m] - other[m] + values[m + 1] - other[m + 1]) / 10;
    }
    if (lead >= 1 && (!best || lead > best.lead))
      best = { start, end: start + 5, lead };
  }
  return best;
}

export function winRatesByDuration(sample: Game[]) {
  const breaks = [0, 25, 30, 35, Infinity];
  return ["<25 分", "25–29 分", "30–34 分", "35 分以上"].map((label, i) => {
    const games = sample.filter(
      (g) => g.minutes >= breaks[i] && g.minutes < breaks[i + 1],
    );
    return {
      label,
      total: games.length,
      wins: games.filter((g) => g.win).length,
      rate: games.length ? wr(games) : null,
    };
  });
}

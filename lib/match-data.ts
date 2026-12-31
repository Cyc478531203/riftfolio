import { loadout, questLane } from "./equipment";
import { z } from "zod";
import type { Role } from "../domain/champions";
import {
  isPracticeGame,
  type ScoreRow,
  type Scoreboard,
} from "../domain/history";
import { primaryIcons, secondaryIcons, type RuneChoice } from "../domain/runes";
import { parseQuery } from "../domain/lookup";

type Fields = Record<string, unknown>;
function fields(raw: unknown): Fields {
  return raw && typeof raw === "object" ? (raw as Fields) : {};
}
export function positionRole(value: unknown): Role | undefined {
  if (typeof value !== "string") return;
  switch (value.trim().toUpperCase()) {
    case "TOP":
      return "上单";
    case "JUNGLE":
      return "打野";
    case "MID":
    case "MIDDLE":
      return "中单";
    case "BOT":
    case "BOTTOM":
      return "下路";
    case "UTILITY":
    case "SUPPORT":
      return "辅助";
  }
}
export function laneOf(
  raw: unknown,
  queue: number,
  assigned?: Role,
): Role | undefined {
  if (![400, 420, 430, 440, 490].includes(queue)) return;
  if (assigned) return assigned;
  const p = fields(raw),
    stats = fields(p.stats);
  for (const value of [
    p.assignedPosition,
    p.selectedPosition,
    stats.assignedPosition,
    stats.selectedPosition,
  ]) {
    const role = positionRole(value);
    if (role) return role;
  }
  const task = questLane(stats.roleBoundItem ?? p.roleBoundItem);
  if (task) return task;
  const team = positionRole(p.teamPosition) ?? positionRole(stats.teamPosition);
  if (team) return team;
  const { lane, role } = fields(p.timeline);
  // Never infer top (or any other lane) from a lack of Smite. Discard a
  // contradictory inferred jungle role only when both spell IDs are known.
  const spells = [p.spell1Id ?? p.summoner1Id, p.spell2Id ?? p.summoner2Id];
  const noSmite = spells.every(
    (id) =>
      typeof id === "number" && Number.isSafeInteger(id) && id > 0 && id !== 11,
  );
  const individual = positionRole(
    p.individualPosition ?? stats.individualPosition,
  );
  if (individual && !(individual === "打野" && noSmite)) return individual;
  if (lane === "BOTTOM" || lane === "BOT") {
    if (role === "DUO_SUPPORT") return "辅助";
    if (role === "DUO_CARRY") return "下路";
  }
  if (lane === "TOP") return "上单";
  if (lane === "JUNGLE" && !noSmite) return "打野";
  if (lane === "MIDDLE" || lane === "MID") return "中单";
}

export function isRemake(raw: unknown): boolean {
  const g = fields(raw);
  if (typeof g.isRemake === "boolean") return g.isRemake;
  if (g.remake === true || g.endOfGameResult === "GameRemake") return true;
  const flags = [
    g,
    ...(Array.isArray(g.participants) ? g.participants : []),
  ].map((row) => {
    const p = fields(row);
    return p.stats ? fields(p.stats) : p;
  });
  return flags.some(
    (p) =>
      p.gameEndedInEarlySurrender === true ||
      p.teamEarlySurrendered === true ||
      (p.gameEndedInSurrender === true &&
        typeof g.gameDuration === "number" &&
        g.gameDuration > 0 &&
        g.gameDuration <= 300 &&
        [400, 420, 430, 440, 490].includes(Number(g.queueId))),
  );
}
// Older clients may omit the style but include the two selected secondary perks.
const secondaryTrees = new Map<number, number>();
for (const [tree, perks] of Object.entries({
  8000: [9101, 9111, 8009, 9104, 9105, 9103, 8014, 8017, 8299],
  8100: [8126, 8139, 8143, 8137, 8140, 8141, 8135, 8105, 8106],
  8200: [8224, 8226, 8275, 8210, 8234, 8233, 8237, 8232, 8236],
  8300: [8306, 8304, 8321, 8313, 8352, 8345, 8347, 8410, 8316],
  8400: [8446, 8463, 8401, 8429, 8444, 8473, 8451, 8453, 8242],
})) {
  for (const perk of perks) secondaryTrees.set(perk, Number(tree));
}

export function runeChoice(raw: unknown): RuneChoice {
  const stats = fields(raw);
  const styles = fields(stats.perks).styles;
  const choices = Array.isArray(styles) ? styles.map(fields) : [];
  const primary =
    choices.find((s) => s.description === "primaryStyle") ??
    choices.find((s) => s.description !== "subStyle");
  const secondary =
    choices.find((s) => s.description === "subStyle") ??
    choices.find((s) => s !== primary);
  const selection = (style: Fields | undefined, index: number) =>
    Array.isArray(style?.selections)
      ? fields(style.selections[index]).perk
      : undefined;
  const main = selection(primary, 0) ?? stats.perk0;
  const sub = secondary?.style ?? stats.perkSubStyle ?? stats.perkSubstyle;
  const result: RuneChoice = {};
  if (typeof main === "number" && primaryIcons[main]) result.keystone = main;
  if (typeof sub === "number" && secondaryIcons[sub])
    result.secondaryStyle = sub;
  else {
    for (const minor of [
      selection(secondary, 0),
      selection(secondary, 1),
      stats.perk4,
      stats.perk5,
    ]) {
      if (typeof minor === "number" && secondaryTrees.has(minor)) {
        result.secondaryStyle = secondaryTrees.get(minor);
        break;
      }
    }
  }
  return result;
}

const count = z.number().int().nonnegative().safe();
const score = z.object({
  win: z.boolean(),
  kills: count,
  deaths: count,
  assists: count,
});
function identity(person: Fields) {
  if (
    person.privacy === "PRIVATE" ||
    person.isAnonymous === true ||
    person.isBot === true
  )
    return {};
  const legacy =
    typeof person.summonerName === "string"
      ? person.summonerName.split("#")
      : [];
  const name = person.riotIdGameName || person.gameName || legacy[0];
  const tag =
    person.riotIdTagline || person.riotIdTagLine || person.tagLine || legacy[1];
  const query = parseQuery({ name, tag, region: "local" });
  return query ? { name: query.name, tag: query.tag } : {};
}

// Map LCU identities by participantId. Never return platform IDs, tokens or arbitrary source fields.
export function scoreboard(raw: unknown): Scoreboard | undefined {
  if (isPracticeGame(raw)) return;
  const game = fields(raw);
  const participants = game.participants;
  if (!Array.isArray(participants) || participants.length !== 10) return;
  const identities = new Map<number, Fields>();
  if (Array.isArray(game.participantIdentities)) {
    for (const rawIdentity of game.participantIdentities) {
      const entry = fields(rawIdentity);
      const id = entry.participantId;
      if (typeof id === "number" && Number.isSafeInteger(id)) {
        if (identities.has(id)) return;
        identities.set(id, fields(entry.player));
      }
    }
  }
  const seen = new Set<number>();
  const players: ScoreRow[] = [];
  for (const rawParticipant of participants) {
    const p = fields(rawParticipant);
    const stats = p.stats ? fields(p.stats) : p;
    const parsed = score.safeParse(stats);
    const champ = count.positive().safeParse(p.championId);
    if (
      !parsed.success ||
      !champ.success ||
      (p.teamId !== 100 && p.teamId !== 200)
    )
      return;
    const id = p.participantId;
    if (typeof id === "number") {
      if (seen.has(id)) return;
      seen.add(id);
    }
    const person = p.stats ? identities.get(Number(id)) : p;
    players.push({
      ...parsed.data,
      champion: champ.data,
      side: p.teamId === 100 ? "blue" : "red",
      ...identity(person ?? {}),
      ...runeChoice(stats),
      ...loadout(stats),
      lane: laneOf(p, Number(game.queueId)),
    });
  }
  if (players.filter((p) => p.side === "blue").length !== 5) return;
  return { players, remake: isRemake(game) };
}

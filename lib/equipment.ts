import type { Role } from "../domain/champions";

// Data Dragon 16.24.1. Only the dedicated role slot identifies a bot
// laner's boots or a support's ward. Ordinary inventory slots never do.
const tasks = new Map<number, Role>();
function register(lane: Role, ids: number[]) {
  for (const id of ids) tasks.set(id, lane);
}
register("上单", [1090, 1200, 1220, 1221, 1222]);
register("打野", [1094, 1204, 1205, 1209, 1210, 1211]);
register("中单", [1091, 1201, 1206]);
register("下路", [1092, 1202, 1207]);
register("辅助", [1093, 1203, 1208]);

const boots = new Set([
  1001, 3006, 3008, 3009, 3010, 3020, 3047, 3111, 3117, 3158, 3170, 3171, 3172,
  3173, 3174, 3175, 3176,
]);
function extraSlot(id: unknown) {
  return typeof id === "number" && (boots.has(id) || id === 2055) ? id : 0;
}
export function questLane(id: unknown): Role | undefined {
  if (typeof id !== "number") return;
  if (extraSlot(id)) return id === 2055 ? "辅助" : "下路";
  return tasks.get(id);
}

type Stats = Record<string, unknown>;
function item(id: unknown) {
  return typeof id === "number" &&
    Number.isSafeInteger(id) &&
    id > 0 &&
    id < 100000 &&
    !tasks.has(id)
    ? id
    : 0;
}
export function inventory(stats: Stats) {
  const slots = Array.from({ length: 6 }, (_, i) => item(stats["item" + i]));
  const extra = extraSlot(stats.roleBoundItem);
  if (extra && !slots.includes(extra)) slots.push(extra);
  return slots;
}

export function loadout(stats: Stats) {
  const items = inventory(stats);
  const trinket = item(stats.item6);
  return {
    ...(items.some(Boolean) ? { items } : {}),
    ...(trinket ? { trinket } : {}),
  };
}

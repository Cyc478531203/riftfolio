import type { Role } from "../../domain/champions";
import { positionRole } from "../../lib/match-data";

// Keep only the local cell's assignment. Never use a preferred role, a
// teammate's slot, champion stereotypes or the order of recent matches.
export function localAssignment(raw: Buffer | null) {
  if (!raw) return;
  try {
    const selection = JSON.parse(raw.toString("utf8"));
    const game = Number(selection?.gameId);
    const cell = selection?.localPlayerCellId;
    if (
      !Number.isSafeInteger(game) ||
      game <= 0 ||
      !Number.isSafeInteger(cell) ||
      cell < 0 ||
      selection.isSpectating ||
      selection.isCustomGame ||
      !Array.isArray(selection.myTeam)
    )
      return;
    const self = selection.myTeam.filter(
      (row: { cellId?: unknown }) => row?.cellId === cell,
    );
    if (self.length !== 1) return;
    const lane = positionRole(self[0].assignedPosition);
    if (lane) return { game, lane };
  } catch {
    /* Some clients return an empty session while entering draft. */
  }
}

export type AssignedLane = (owner: string, game: number) => Role | undefined;
export function positionBook() {
  const entries = new Map<number, Role>();
  let account = "",
    login = "";
  function begin(owner: string, epoch: string) {
    if (account !== owner || login !== epoch) entries.clear();
    account = owner;
    login = epoch;
  }
  return {
    begin,
    clear: () => begin("", ""),
    record(owner: string, epoch: string, raw: Buffer | null) {
      if (!account || account !== owner || login !== epoch) return;
      const row = localAssignment(raw);
      if (!row) return;
      entries.set(row.game, row.lane);
      if (entries.size > 100) entries.delete(entries.keys().next().value!);
    },
    lane: (owner: string, game: number) =>
      account === owner ? entries.get(game) : undefined,
  };
}

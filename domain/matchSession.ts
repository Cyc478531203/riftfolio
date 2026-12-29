import type { ClientView } from "./identity";
import type { LocalPlayer } from "./games";
import type { RecentMatch } from "./history";

type Snapshot = { player: LocalPlayer; games: RecentMatch[]; updated: number };
export type MatchSession = {
  client: ClientView;
  revision: number;
  status: "idle" | "loading" | "ready" | "error";
  snapshot?: Snapshot;
};
export const initialSession: MatchSession = {
  client: { state: "checking" },
  revision: 0,
  status: "idle",
};
type Event =
  | { type: "client"; client: ClientView }
  | { type: "refresh" }
  | { type: "loaded"; revision: number; games: RecentMatch[]; now: number }
  | { type: "failed"; revision: number }
  | { type: "exit" };

// The last successful read lives for this document only. Never hydrate a
// match snapshot from account storage, cookies, a query parameter or D1.
export function matchSession(state: MatchSession, event: Event): MatchSession {
  if (event.type === "exit")
    return { ...initialSession, revision: state.revision + 1 };
  if (event.type === "client") {
    const client = event.client;
    const prev = state.client;
    if (client.state === "connected") {
      if (
        prev.state === "connected" &&
        prev.player.id === client.player.id &&
        prev.epoch === client.epoch
      )
        return { ...state, client };
      // Any new login, even with the same ID, revokes the previous snapshot.
      return { client, revision: state.revision + 1, status: "loading" };
    }
    return {
      client,
      revision: state.revision + Number(prev.state === "connected"),
      status: "idle",
      snapshot:
        client.state === "browser" || client.state === "checking"
          ? undefined
          : state.snapshot,
    };
  }
  if (state.client.state !== "connected") return state;
  if (event.type === "refresh")
    return { ...state, status: "loading", revision: state.revision + 1 };
  if (state.revision !== event.revision) return state;
  if (event.type === "failed") return { ...state, status: "error" };
  return {
    ...state,
    status: "ready",
    snapshot: {
      player: state.client.player,
      games: event.games,
      updated: event.now,
    },
  };
}

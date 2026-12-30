import type { ClientView } from "./identity";
import type { LocalPlayer } from "./games";
import type { RecentMatch } from "./history";

type Snapshot = { player: LocalPlayer; games: RecentMatch[]; updated: number };
// The match-history endpoint may return the previous list for a while after
// the game ends. Compare the newest start time, not the length of a full page.
type PostGame = { after?: number; attempts: number };
const settlementDelays = [0, 5000, 10000, 20000, 30000];
export type MatchSession = {
  client: ClientView;
  revision: number;
  status: "idle" | "loading" | "ready" | "error";
  snapshot?: Snapshot;
  postGame?: PostGame;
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

export function nextHistoryDelay(state: MatchSession): number | null {
  if (state.client.state !== "connected" || state.status === "loading")
    return null;
  if (state.postGame) return settlementDelays[state.postGame.attempts];
  if (state.status === "error") return 30000;
  if (state.client.activity === "playing") return null;
  // Also covers clients without the optional phase endpoint, and a browser
  // that slept through an entire game and missed both transitions.
  return 120000;
}

function afterRead(
  pending: PostGame | undefined,
  newest?: number,
): PostGame | undefined {
  if (!pending) return;
  if (
    newest !== undefined &&
    pending.after !== undefined &&
    newest > pending.after
  )
    return;
  const attempts = pending.attempts + 1;
  if (attempts >= settlementDelays.length) return;
  return { after: pending.after ?? newest, attempts };
}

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
      ) {
        const phase = client.activity;
        const ended =
          (phase === "settling" && prev.activity !== "settling") ||
          (phase === "idle" && prev.activity === "playing");
        if (ended && !state.postGame) {
          return {
            ...state,
            client,
            revision: state.revision + 1,
            status: "loading",
            postGame: {
              after: state.snapshot
                ? (state.snapshot.games[0]?.started ?? 0)
                : undefined,
              attempts: 0,
            },
          };
        }
        if (phase === "playing" && state.postGame)
          return { ...state, client, postGame: undefined };
        return { ...state, client };
      }
      // Any new login, even with the same ID, revokes the previous snapshot.
      return {
        client,
        revision: state.revision + 1,
        status: "loading",
        ...(client.activity === "settling"
          ? { postGame: { attempts: 0 } }
          : {}),
      };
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
    return state.status === "loading"
      ? state
      : { ...state, status: "loading", revision: state.revision + 1 };
  if (state.revision !== event.revision) return state;
  if (event.type === "failed")
    return { ...state, status: "error", postGame: afterRead(state.postGame) };
  const newest = event.games[0]?.started ?? 0;
  const stale = newest < (state.snapshot?.games[0]?.started ?? 0);
  return {
    ...state,
    status: "ready",
    postGame: afterRead(state.postGame, newest),
    snapshot: stale
      ? state.snapshot
      : {
          player: state.client.player,
          games: event.games,
          updated: event.now,
        },
  };
}

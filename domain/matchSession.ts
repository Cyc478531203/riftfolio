import type { ClientView } from "./identity";
import type { LocalPlayer } from "./games";
import {
  isPracticeGame,
  type RecentMatch,
  type HistoryLimit,
  type LocalHistorySource,
  type Scoreboard,
} from "./history";

type Snapshot = {
  player: LocalPlayer;
  games: RecentMatch[];
  updated: number;
  source?: LocalHistorySource;
};
// The match-history endpoint may return the previous list for a while after
// the game ends. Compare the newest start time, not the length of a full page.
type PostGame = { after?: number; attempts: number };
const settlementDelays = [0, 5000, 10000, 20000, 30000];
export type MatchSession = {
  client: ClientView;
  revision: number;
  limit?: HistoryLimit;
  partial?: boolean;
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
  | { type: "details"; game: RecentMatch; board: Scoreboard; epoch: string }
  | { type: "limit"; limit: HistoryLimit }
  | {
      type: "loaded";
      revision: number;
      games: RecentMatch[];
      now: number;
      partial?: boolean;
      source?: LocalHistorySource;
    }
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
      limit: state.limit,
      partial: state.partial,
      snapshot:
        client.state === "browser" || client.state === "checking"
          ? undefined
          : state.snapshot,
    };
  }
  if (state.client.state !== "connected") return state;
  if (event.type === "details") {
    if (!state.snapshot || event.epoch !== state.client.epoch) return state;
    const games = state.snapshot.games.map((g) =>
      g.started === event.game.started && g.champion === event.game.champion
        ? {
            ...g,
            scoreboard: event.board,
            ...(event.board.remake ? { remake: true } : {}),
          }
        : g,
    );
    return { ...state, snapshot: { ...state.snapshot, games } };
  }
  if (event.type === "limit") {
    if (
      state.status === "ready" &&
      !state.postGame &&
      state.snapshot &&
      state.snapshot.games.length >= event.limit
    )
      return { ...state, limit: event.limit };
    return {
      ...state,
      limit: event.limit,
      revision: state.revision + 1,
      status: "loading",
    };
  }
  if (event.type === "refresh")
    return state.status === "loading"
      ? state
      : { ...state, status: "loading", revision: state.revision + 1 };
  if (state.revision !== event.revision) return state;
  if (event.type === "failed")
    return { ...state, status: "error", postGame: afterRead(state.postGame) };
  // Older helpers may still return queue 3140. Filter before merging,
  // so neither the retained snapshot nor preference samples include it.
  const incoming = event.games.filter((game) => !isPracticeGame(game));
  const newest = incoming[0]?.started ?? 0;
  const stale = newest < (state.snapshot?.games[0]?.started ?? 0);
  // Retain already loaded rows only within this login. A new epoch always
  // starts empty, including when signing back into the same account.
  const merged = new Map(state.snapshot?.games.map((g) => [g.started, g]));
  for (const game of incoming) {
    const saved = merged.get(game.started);
    const board = saved?.champion === game.champion && saved.scoreboard;
    merged.set(
      game.started,
      board
        ? {
            ...game,
            scoreboard: board,
            ...(board.remake ? { remake: true } : {}),
          }
        : game,
    );
  }
  const games = [...merged.values()]
    .sort((a, b) => b.started - a.started)
    .slice(0, 100);
  return {
    ...state,
    status: "ready",
    partial: stale ? state.partial : event.partial,
    postGame: afterRead(state.postGame, newest),
    snapshot: stale
      ? state.snapshot
      : {
          player: state.client.player,
          games,
          updated: event.now,
          ...(event.source && { source: event.source }),
        },
  };
}

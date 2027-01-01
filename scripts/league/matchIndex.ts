import type { RecentMatch, Scoreboard } from "../../domain/history";
import type { OpenHistory } from "./sgpTransport";

type Reference = {
  id: number;
  queue: number;
  expires: number;
  board?: Scoreboard;
};
type Selection = Pick<RecentMatch, "started" | "champion" | "page" | "sgpPage">;

// This index is private to a login. Never accept a match ID from the browser
// or cache the result of a public-profile privacy check.
export function matchIndex(now = Date.now) {
  const entries = new Map<string, Reference>();
  return (owner: string, target?: string) => {
    function key(game: Selection) {
      return JSON.stringify([
        owner,
        target,
        game.sgpPage,
        game.page ?? 0,
        game.started,
        game.champion,
      ]);
    }
    return {
      remember({
        game,
        id,
        board,
      }: {
        game: RecentMatch;
        id?: number;
        board?: Scoreboard;
      }) {
        if (!id) return;
        const k = key(game);
        entries.delete(k);
        entries.set(k, {
          id,
          queue: game.queue,
          expires: now() + 120000,
          board,
        });
        if (entries.size > 500) entries.delete(entries.keys().next().value!);
      },
      find(game: Selection) {
        const entry = entries.get(key(game));
        if (entry && entry.expires > now()) return entry;
      },
    };
  };
}
export type MatchIndex = ReturnType<typeof matchIndex>;
export type MatchSource = { readonly matches: MatchIndex; sgp?: OpenHistory };

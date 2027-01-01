import type { MatchSource } from "./matchIndex";
import { z } from "zod";
import { scoreboard } from "../../lib/match-data";
import type { Scoreboard } from "../../domain/history";
import { parseQuery } from "../../domain/lookup";
import { sessionReader, riotRoot, readClient } from "./client";
import { withAccount, readPage } from "./history";
import { resolvePublic } from "./lookup";
import { sgpHistory } from "./sgp";
import { pageSize, scanLimit } from "./sgpTransport";

type DetailResult =
  | { status: 200; data: Scoreboard }
  | { status: 400 | 403 | 404 | 502 };
const request = z
  .object({
    started: z.number().int().positive().safe(),
    champion: z.number().int().positive().safe(),
    page: z.number().int().min(0).max(80).multipleOf(20).default(0),
    sgpPage: z
      .number()
      .int()
      .min(0)
      .lt(scanLimit)
      .multipleOf(pageSize)
      .optional(),
    query: z.unknown().optional(),
  })
  .strict();

export function createDetailReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
  source?: MatchSource,
) {
  return async (expected: string, input: unknown) => {
    const valid = request.safeParse(input);
    if (!valid.success) return { status: 400 } as const;
    const { started, champion, page, query, sgpPage } = valid.data;
    return withAccount<DetailResult>(
      async (get, viewer) => {
        let target: string | undefined;
        if (query !== undefined) {
          const q = parseQuery(query);
          if (q?.region !== "local") return { status: 400 };
          const profile = await resolvePublic(get, q);
          if (profile.status !== 200) return profile;
          target = profile.id;
        }
        // Match IDs must come from this account's history or a reverified public profile.
        const index = source?.matches(expected, target);
        if (sgpPage !== undefined) {
          if (!source?.sgp || !index || page !== 0) return { status: 400 };
          const select = { started, champion, sgpPage };
          if (!index.find(select)) {
            const loaded = await sgpHistory(
              { get, viewer, target, index, open: source.sgp },
              20,
              sgpPage,
            );
            if (!loaded) return { status: 502 };
          }
          const board = index.find(select)?.board;
          return board ? { status: 200, data: board } : { status: 404 };
        }
        let entry: { id: number; queue: number } | undefined = index?.find({
          started,
          champion,
          page,
        });
        if (!entry) {
          const history = await readPage(get, page, target);
          const found = history?.rows.find(
            ({ game }) =>
              game.started === started && game.champion === champion,
          );
          if (!found?.id) return { status: 404 };
          index?.remember(found);
          entry = { id: found.id, queue: found.game.queue };
        }
        const raw = await get(`/lol-match-history/v1/games/${entry.id}`);
        if (!raw) return { status: 404 };
        const data = JSON.parse(raw.toString("utf8"));
        if (
          Number(data?.gameId) !== entry.id ||
          data?.gameCreation !== started ||
          data?.queueId !== entry.queue
        )
          return { status: 502 };
        const result = scoreboard(data);
        if (!result || !result.players.some((p) => p.champion === champion))
          return { status: 502 };
        return { status: 200, data: result };
      },
      discover,
      root,
      read,
    )(expected);
  };
}

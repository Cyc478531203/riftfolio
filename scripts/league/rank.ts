import { isTier, type Ranked, type RankedQueues } from "../../domain/rank";

// undefined = unavailable, null = the client explicitly reported no current rank.
export function currentRanks(
  raw: Buffer | null,
  puuid?: string,
): RankedQueues | undefined {
  if (!raw) return;
  try {
    const data = JSON.parse(raw.toString("utf8"));
    if (data?.puuid && data.puuid !== puuid) return;
    const ranks: RankedQueues = {};
    for (const type of ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"]) {
      const q =
        data?.queueMap?.[type] ??
        (Array.isArray(data?.queues)
          ? data.queues.find(
              (row: { queueType?: string }) => row?.queueType === type,
            )
          : undefined);
      if (!q) continue;
      const key = type === "RANKED_SOLO_5x5" ? "solo" : "flex";
      if (q.tier === "UNRANKED" || q.tier === "" || q.tier === "NONE")
        ranks[key] = null;
      if (!isTier(q.tier)) continue;
      ranks[key] = {
        queue: type === "RANKED_SOLO_5x5" ? "单双排" : "灵活组排",
        tier: q.tier,
        division:
          !["MASTER", "GRANDMASTER", "CHALLENGER"].includes(q.tier) &&
          ["I", "II", "III", "IV"].includes(q.division)
            ? q.division
            : "",
        lp:
          Number.isSafeInteger(q.leaguePoints) && q.leaguePoints >= 0
            ? q.leaguePoints
            : null,
      };
    }
    if (Object.keys(ranks).length) return ranks;
  } catch {
    return;
  }
}
export function preferredRank(ranks?: RankedQueues): Ranked | null | undefined {
  return (
    ranks?.solo ?? ranks?.flex ?? (ranks?.solo === null ? null : undefined)
  );
}
export function currentRank(raw: Buffer | null, puuid?: string) {
  return preferredRank(currentRanks(raw, puuid));
}

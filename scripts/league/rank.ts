import { isTier, type Ranked } from "../../domain/rank";

// undefined = unavailable, null = the client explicitly reported no current rank.
export function currentRank(
  raw: Buffer | null,
  puuid?: string,
): Ranked | null | undefined {
  if (!raw) return;
  try {
    const data = JSON.parse(raw.toString("utf8"));
    if (data?.puuid && data.puuid !== puuid) return;
    let unranked = false;
    for (const type of ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"]) {
      const q =
        data?.queueMap?.[type] ??
        (Array.isArray(data?.queues)
          ? data.queues.find(
              (row: { queueType?: string }) => row?.queueType === type,
            )
          : undefined);
      if (!q) continue;
      if (q.tier === "UNRANKED" || q.tier === "" || q.tier === "NONE")
        unranked = true;
      if (!isTier(q.tier)) continue;
      return {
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
    if (unranked) return null;
  } catch {
    return;
  }
}

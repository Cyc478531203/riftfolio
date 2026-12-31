import { useState } from "react";
import { Shield, ShieldQuestion } from "lucide-react";
import { isLocalPlayer, type Player } from "@/domain/games";
import { isTier, tiers } from "@/domain/rank";

export function RankCrest({ player }: { player: Player }) {
  const [failed, setFailed] = useState("");
  const local = isLocalPlayer(player);
  const ranked = local ? player.ranked : undefined;
  const tier = local
    ? ranked?.tier
    : Object.keys(tiers).find(
        (t) => isTier(t) && player.rank.startsWith(tiers[t]),
      );
  const label = local
    ? ranked && isTier(ranked.tier)
      ? [tiers[ranked.tier], ranked.division].join(" ").trim()
      : ranked === null
        ? "未定级"
        : "段位暂不可用"
    : player.rank;
  const lp = local ? ranked?.lp : player.lp;
  return (
    <aside className="rankCrest">
      {isTier(tier) && tier !== failed ? (
        <img
          data-tier={tier}
          alt={tiers[tier] + "徽章"}
          referrerPolicy="no-referrer"
          src={
            "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-" +
            tier.toLowerCase() +
            ".png"
          }
          onError={() => setFailed(tier)}
        />
      ) : local && ranked === undefined ? (
        <ShieldQuestion />
      ) : (
        <Shield />
      )}
      <div>
        <b>{label}</b>
        {ranked && (
          <small>
            {ranked.queue}
            {lp != null && " · " + lp + " 胜点"}
          </small>
        )}
      </div>
    </aside>
  );
}

import { useState } from "react";
import { Shield, ShieldQuestion } from "lucide-react";
import { isLocalPlayer, type Player } from "@/domain/games";
import { isTier, tiers, type Ranked } from "@/domain/rank";

export function RankCrest({ player }: { player: Player }) {
  if (!isLocalPlayer(player)) {
    const tier = Object.keys(tiers).find(
      (t) => isTier(t) && player.rank.startsWith(tiers[t]),
    );
    return (
      <div className="rankPair">
        <Crest demo={{ tier, label: player.rank }} />
      </div>
    );
  }
  const old = player.ranked;
  const ranks = player.ranks ?? {
    solo: old?.queue === "单双排" ? old : old === null ? null : undefined,
    flex: old?.queue === "灵活组排" ? old : undefined,
  };
  return (
    <div className="rankPair" aria-label="当前排位">
      <Crest ranked={ranks.solo} queue="单双排" />
      <Crest ranked={ranks.flex} queue="灵活组排" />
    </div>
  );
}

function Crest({
  ranked,
  queue,
  demo,
}: {
  ranked?: Ranked | null;
  queue?: string;
  demo?: { tier?: string; label: string };
}) {
  const [failed, setFailed] = useState("");
  const tier = demo?.tier ?? ranked?.tier;
  const label =
    demo?.label ??
    (ranked && isTier(ranked.tier)
      ? [tiers[ranked.tier], ranked.division].join(" ").trim()
      : ranked === null
        ? "未定级"
        : "段位暂不可用");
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
      ) : !demo && ranked === undefined ? (
        <ShieldQuestion />
      ) : (
        <Shield />
      )}
      <div>
        {queue && <small>{queue}</small>}
        <b>{label}</b>
        {ranked?.lp != null && <span>{ranked.lp} 胜点</span>}
      </div>
    </aside>
  );
}

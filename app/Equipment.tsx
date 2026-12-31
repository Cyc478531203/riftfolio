import { useState } from "react";
import type { ScoreRow } from "@/domain/history";
import { items as itemNames } from "@/domain/games";

// Reuse the portrait CDN connection. Data Dragon covers missing icons.
function Slot({ id }: { id: number }) {
  const [failed, setFailed] = useState(0);
  if (!Number.isSafeInteger(id) || id <= 0 || id >= 100000)
    return <span aria-hidden="true" />;
  const label = itemNames[id] ?? "装备 #" + id;
  return (
    <span tabIndex={0} aria-label={label} role="img">
      {failed < 2 ? (
        <img
          alt=""
          referrerPolicy="no-referrer"
          src={
            (failed
              ? "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/"
              : "https://game.gtimg.cn/images/lol/act/img/item/") +
            id +
            ".png"
          }
          onError={() => setFailed(failed + 1)}
        />
      ) : (
        "?"
      )}
    </span>
  );
}

export function Equipment({
  items = [],
  trinket,
}: Pick<ScoreRow, "items" | "trinket">) {
  const slots = Array.from(
    { length: items.length > 6 ? 7 : 6 },
    (_, i) => items[i] ?? 0,
  );
  return (
    <div className="scoreItems" role="group" aria-label="终局出装与饰品">
      {slots.map((id, i) => (
        <Slot key={i + "-" + id} id={id} />
      ))}
      <Slot key={"ward-" + trinket} id={trinket ?? 0} />
    </div>
  );
}

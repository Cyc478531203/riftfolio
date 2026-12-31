import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { primaryIcons, secondaryIcons, type RuneChoice } from "@/domain/runes";

function RuneIcon({ icon }: { icon?: string }) {
  const [failed, setFailed] = useState(false);
  if (!icon || failed) return <CircleHelp size={17} aria-hidden="true" />;
  return (
    <img
      src={
        "https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/" +
        icon +
        ".png"
      }
      loading="lazy"
      referrerPolicy="no-referrer"
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

export function RunePair({ keystone, secondaryStyle }: RuneChoice) {
  const main = keystone ? primaryIcons[keystone] : undefined;
  const sub = secondaryStyle ? secondaryIcons[secondaryStyle] : undefined;
  if (!main && !sub) return null;
  return (
    <button
      className="runePair"
      type="button"
      aria-label={`主系 ${main?.[0] ?? "未知"} · 副系 ${sub?.[0] ?? "未知"}`}
      onClick={(event) => event.currentTarget.focus({ preventScroll: true })}
    >
      <span>
        <RuneIcon key={keystone} icon={main?.[1]} />
      </span>
      <span>
        <RuneIcon key={secondaryStyle} icon={sub?.[1]} />
      </span>
    </button>
  );
}

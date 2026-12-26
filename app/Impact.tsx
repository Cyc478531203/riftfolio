import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { avg, groupBy, wr, type Game } from "@/domain/games";
import { roles } from "@/domain/champions";
import { useWorkspace } from "./context";

// Compare a changed champion in the same lane and on the same side of the matchup.
export function Impact({
  matches,
  version,
  champ,
}: {
  matches: Game[];
  version: string;
  champ?: string;
}) {
  const { patches, detail } = useWorkspace();
  const [open, setOpen] = useState(false);
  const previous =
    patches[patches.findIndex((p) => p.version === version) + 1]?.version;
  if (!previous || !matches.length) return null;
  const windows = matches.filter(
    (m) => m.patch === previous || m.patch === version,
  );
  const groups = groupBy(
    windows,
    (m) =>
      m.role +
      " · " +
      (champ ? (m.champ === champ ? "我使用" : "我对阵") : "我使用"),
  );
  if (!groups.length) return null;
  return (
    <div className="impact">
      <button
        className="plain"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        同分路回看 · {previous} 与 {version}
        <ChevronDown size={15} />
      </button>
      {open &&
        groups
          .sort(
            ([a], [b]) =>
              roles.findIndex((r) => a.startsWith(r)) -
              roles.findIndex((r) => b.startsWith(r)),
          )
          .map(([name, rows]) => (
            <div key={name} className="impactRow">
              <b>{name}</b>
              {[previous, version].map((p) => {
                const games = rows.filter((g) => g.patch === p);
                return (
                  <button
                    key={p}
                    disabled={!games.length}
                    onClick={() => detail(games[0])}
                  >
                    <small>
                      {p} · {games.length} 场
                    </small>
                    {games.length ? (
                      <span>
                        胜率 {wr(games)}% · 10 分经济差{" "}
                        {avg(games, (m) => m.gold10).toFixed(0)}
                      </span>
                    ) : (
                      <span>暂无样本</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
      {open && (
        <small>
          点一组看最近一场。样本只描述历史表现，版本影响还会受到阵容和对位变化的干扰。
        </small>
      )}
    </div>
  );
}

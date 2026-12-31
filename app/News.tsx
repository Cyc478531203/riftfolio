import { useEffect, useState } from "react";
import {
  BookOpen,
  RefreshCw,
  Search,
  Bookmark,
  Clock3,
  ChevronDown,
  ArrowUpRight,
  ArrowDownRight,
  ArrowUpDown,
  Minus,
} from "lucide-react";
import { follows, watchKey } from "@/domain/patchRead";
import { patchChampion } from "@/domain/patchChampion";
import { items } from "@/domain/games";
import { useWorkspace } from "./context";
import { Impact } from "./Impact";
import { Portrait } from "./ui";

import {
  directions,
  direction,
  affectedParts,
  type Direction,
} from "@/domain/direction";

const icons = {
  加强: ArrowUpRight,
  削弱: ArrowDownRight,
  混合: ArrowUpDown,
  调整: Minus,
};

function DirectionLabel({ value }: { value: Direction }) {
  const Icon = icons[value];
  return (
    <span className="direction" data-kind={value}>
      <Icon size={16} />
      {value}
    </span>
  );
}

export function News({
  favoriteUpdates,
  readingFavorites,
  online,
  checking,
  checked,
  refresh,
}: {
  favoriteUpdates: string[];
  readingFavorites: (version: string) => void;
  online: boolean;
  checking: boolean;
  checked: number;
  refresh: () => void;
}) {
  const { patches, games, records, save, study, player } = useWorkspace();
  const [version, setVersion] = useState("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "saved" | "related">("all");
  const [kind, setKind] = useState<Direction | "全部">("全部");
  const [open, setOpen] = useState("");
  const patch = patches.find((p) => p.version === version) || patches[0];
  useEffect(() => {
    readingFavorites(scope === "saved" ? patch.version : "");
  }, [scope, patch.version, readingFavorites]);
  const selected = patch.changes.map((c) => {
    const champ = patchChampion(c);
    const relevant = games.filter((g) =>
      champ
        ? champ.id === g.champ || champ.id === g.enemy
        : [...g.gear.map((i) => items[i]), g.rune, ...g.runes].some(
            (s) => s && c.name.includes(s),
          ),
    );
    const saved = follows(records, c);
    return {
      ...c,
      champ,
      relevant,
      saved,
      kind: direction(c),
      parts: affectedParts(c),
    };
  });
  const saved = selected.filter((c) => c.saved);
  const related = selected.filter((c) => c.relevant.length);
  const filtered = (
    scope === "saved" ? saved : scope === "related" ? related : selected
  ).filter((c) =>
    [c.name, c.group, c.champ?.aliases, ...c.details]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const visible = filtered.filter((c) => kind === "全部" || c.kind === kind);
  return (
    <div className="news">
      <div className="stack">
        <section className="panel">
          <header>
            <h2>
              <Clock3 />
              国服版本
            </h2>
          </header>
          {patches.map((p) => (
            <button
              className="release"
              key={p.version}
              aria-pressed={patch.version === p.version}
              onClick={() => {
                setVersion(p.version);
                setKind("全部");
                setOpen("");
                setQuery("");
              }}
            >
              <b>{p.version}</b>
              <small>{p.date}</small>
            </button>
          ))}
          <p className="newsStatus">
            {checking
              ? "正在检查国服公告…"
              : online
                ? "已同步 · " + new Date(checked).toLocaleString("zh-CN")
                : "使用已保存的公告摘要"}
            <br />
            页面开启时每 15 分钟检查
          </p>
          <button
            className="secondary wide"
            disabled={checking}
            onClick={refresh}
          >
            <RefreshCw size={15} className={checking ? "spin" : ""} />
            检查更新
          </button>
        </section>
      </div>
      <section className="panel">
        <header>
          <h2>
            <BookOpen />
            {patch.version} 版本改动
          </h2>
          <a target="_blank" rel="noreferrer" href={patch.url}>
            来源 · 英雄联盟国服
          </a>
        </header>
        <div className="directionFilters" aria-label="按改动方向筛选">
          {(["全部", ...directions] as const).map((d) => (
            <button
              key={d}
              aria-pressed={kind === d}
              data-kind={d}
              onClick={() => {
                setKind(d);
                setOpen("");
              }}
            >
              {d === "全部" ? "全部" : <DirectionLabel value={d} />}
              <b>
                {d === "全部"
                  ? filtered.length
                  : filtered.filter((c) => c.kind === d).length}
              </b>
            </button>
          ))}
        </div>
        <div className="archiveFilters">
          <button
            className="secondary"
            aria-pressed={scope === "all"}
            onClick={() => setScope("all")}
          >
            全部对象
          </button>
          <button
            className="secondary"
            aria-pressed={scope === "saved"}
            onClick={() => {
              if (favoriteUpdates.length) setVersion(favoriteUpdates[0]);
              setQuery("");
              setKind("全部");
              setOpen("");
              setScope("saved");
            }}
          >
            我的收藏 · {saved.length}
            {favoriteUpdates.length > 0 && (
              <i className="favoriteDot" role="img" aria-label="收藏有更新" />
            )}
          </button>
          {games.length > 0 && (
            <button
              className="secondary"
              aria-pressed={scope === "related"}
              onClick={() => setScope("related")}
            >
              与{player.name}相关 · {related.length}
            </button>
          )}
          <div className="searchField">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="查询英雄、装备、符文"
            />
          </div>
        </div>
        <small className="directionHint">
          方向按公告数值推断。混合表示有增有减，调整表示方向未明。
        </small>
        {visible.map((c) => {
          const key = [patch.version, c.group, c.name].join(":");
          const expanded = key === open;
          return (
            <article className="change" key={key}>
              <header>
                <button
                  className="changeToggle"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? "" : key)}
                >
                  <DirectionLabel value={c.kind} />
                  {c.champ ? (
                    <Portrait id={c.champ.id} size={38} />
                  ) : (
                    <span className="category">{c.group.slice(0, 2)}</span>
                  )}
                  <span className="changeTitle">
                    <b>{c.champ?.name ?? c.name}</b>
                    <small>{c.parts}</small>
                  </span>
                  {c.relevant.length > 0 && (
                    <small className="related">
                      关联 {c.relevant.length} 场
                    </small>
                  )}
                  <ChevronDown className="disclose" size={17} />
                </button>
                <button
                  aria-label={
                    (c.saved ? "取消关注" : "关注改动") + " " + c.name
                  }
                  className="icon"
                  aria-pressed={c.saved}
                  onClick={() => save(watchKey(c), c.saved ? "0" : "1")}
                >
                  <Bookmark size={18} fill={c.saved ? "#42dfb2" : "none"} />
                </button>
              </header>
              {expanded && (
                <div className="changeDetails">
                  <small>
                    {c.group} · {c.name}
                  </small>
                  {c.details.map((line, j) => (
                    <p key={j}>{line}</p>
                  ))}
                  {c.champ && (
                    <button
                      className="plain mint"
                      onClick={() => study(c.champ!.id)}
                    >
                      研究{c.champ.name} →
                    </button>
                  )}
                  <Impact
                    matches={c.relevant}
                    version={patch.version}
                    champ={c.champ?.id}
                  />
                </div>
              )}
            </article>
          );
        })}
        {!visible.length && <p className="empty">本版没有符合条件的改动。</p>}
      </section>
    </div>
  );
}

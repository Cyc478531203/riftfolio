import { useState } from "react";
import { BookOpen, RefreshCw, Search, Bookmark, Clock3 } from "lucide-react";
import { champions, hero } from "@/domain/champions";
import { items } from "@/domain/games";
import { useWorkspace } from "./context";
import { Impact } from "./Impact";
import { Portrait } from "./ui";

export function News({
  online,
  checking,
  checked,
  refresh,
}: {
  online: boolean;
  checking: boolean;
  checked: number;
  refresh: () => void;
}) {
  const { patches, games, records, save, study } = useWorkspace();
  const [version, setVersion] = useState("");
  const [query, setQuery] = useState("");
  const [mine, setMine] = useState(false);
  const patch = patches.find((p) => p.version === version) || patches[0];
  const selected = patch.changes.map((c) => {
    const champ = c.group.includes("英雄")
      ? champions.find(
          (h) =>
            c.name.split(/\s+/).at(-1) === h.name ||
            c.name === h.name ||
            c.name.replace(/\s/g, "") === (h.title + h.name).replace(/\s/g, ""),
        )
      : undefined;
    const relevant = games.filter((g) =>
      champ
        ? champ.id === g.champ || champ.id === g.enemy
        : [...g.gear.map((i) => items[i]), g.rune, ...g.runes].some(
            (s) => s && c.name.includes(s),
          ),
    );
    const saved = records["watch:" + c.name] === "1";
    return { ...c, champ, relevant, saved };
  });
  const touches = selected.filter((c) => c.relevant.length || c.saved);
  const visible = (mine ? touches : selected).filter((c) =>
    [c.name, c.group, c.champ?.aliases, ...c.details]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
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
        <p>
          你的英雄、对位、装备、符文与收藏共涉及{" "}
          <b className="mint">{touches.length}</b>{" "}
          项改动。关联统计覆盖演示账号的全部分路。
        </p>
        <div className="archiveFilters">
          <button
            className="secondary"
            aria-pressed={!mine}
            onClick={() => setMine(false)}
          >
            全部改动
          </button>
          <button
            className="secondary"
            aria-pressed={mine}
            onClick={() => setMine(true)}
          >
            与我相关
          </button>
          <div className="searchField">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="查询英雄、装备、符文"
            />
          </div>
        </div>
        {visible.map((c, i) => (
          <article className="change" key={c.name + i}>
            <header>
              <h3>
                {c.champ && <Portrait id={c.champ.id} size={36} />}
                {c.name} <small>{c.group}</small>
              </h3>
              <button
                aria-label={c.saved ? "取消关注" : "关注改动"}
                className="icon"
                onClick={() => save("watch:" + c.name, c.saved ? "0" : "1")}
              >
                <Bookmark size={18} fill={c.saved ? "#42dfb2" : "none"} />
              </button>
            </header>
            {c.details.map((line, j) => (
              <p key={j}>{line}</p>
            ))}
            {c.relevant.length > 0 &&
              (c.champ ? (
                <button
                  className="plain mint"
                  onClick={() => study(c.champ!.id)}
                >
                  与你的 {c.relevant.length} 场记录相关 · 研究
                  {hero[c.champ.id].name}
                </button>
              ) : (
                <small>与你的 {c.relevant.length} 场记录相关</small>
              ))}
            <Impact
              matches={c.relevant}
              version={patch.version}
              champ={c.champ?.id}
            />
          </article>
        ))}
        {!visible.length && <p className="empty">本版没有符合条件的改动。</p>}
      </section>
    </div>
  );
}

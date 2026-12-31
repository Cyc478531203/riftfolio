import { useEffect, useState } from "react";
import { Check, BookOpen, Bookmark, Trash2, Plus } from "lucide-react";
import { champions, hero, type Role } from "@/domain/champions";
import type { RecentMatch } from "@/domain/history";
import {
  championByNumber,
  noteKey,
  summarizePreferences,
  type NoteKey,
  type Preference,
} from "@/domain/preferences";
import {
  readPreferences,
  removePreference,
  writePreference,
} from "./preferenceStore";
import { Lanes, Portrait } from "./ui";

const ordered = [...champions].sort((a, b) =>
  a.name.localeCompare(b.name, "zh-CN"),
);
function ChampionSelect({
  value,
  change,
  opponent = false,
}: {
  value: string;
  change: (id: string) => void;
  opponent?: boolean;
}) {
  return (
    <label className="heroSelect">
      {opponent ? "对线英雄" : "我的英雄"}
      <select value={value} onChange={(event) => change(event.target.value)}>
        {opponent && <option value="">通用对线</option>}
        {ordered.map((h) => (
          <option key={h.id} value={h.id}>
            {h.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function newNote(key: NoteKey): Preference {
  return {
    champion: key.champion,
    lane: key.lane,
    opponent: key.opponent,
    rune: "",
    build: "",
    notes: "",
    updated: 0,
  };
}
function title(key: NoteKey) {
  return (
    hero[key.champion].name +
    " · " +
    key.lane +
    (key.opponent ? " vs " + hero[key.opponent].name : "")
  );
}

export function Notebook({
  owner,
  name,
  games,
}: {
  owner: string;
  name: string;
  games: RecentMatch[];
}) {
  const [saved, setSaved] = useState<Preference[]>();
  const [current, setCurrent] = useState<Preference>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let alive = true;
    readPreferences(owner)
      .then((rows) => {
        if (alive) setSaved(rows);
      })
      .catch(() => {
        if (alive)
          setMessage("无法打开个人数据库，请允许此网站使用浏览器存储后重试。");
      });
    return () => {
      alive = false;
    };
  }, [owner]);
  if (!saved) return <p role="status">{message || "正在读取本机笔记…"}</p>;

  const recent = games.find(
    (g) => g.lane && hero[championByNumber[g.champion]],
  );
  const initial = newNote({
    champion: recent ? championByNumber[recent.champion] : "Ahri",
    lane: recent?.lane ?? "中单",
    opponent: "",
  });
  const note = current ?? saved[0] ?? initial;
  const key = noteKey(note);
  const existing = saved.find((row) => noteKey(row) === key);
  const sample = summarizePreferences(games, note.champion, note.lane);
  const dirty = (["rune", "build", "notes"] as const).some(
    (k) => note[k] !== (existing?.[k] ?? ""),
  );
  const blank = ![note.rune, note.build, note.notes].some((v) => v.trim());

  function choose(next: NoteKey) {
    if (noteKey(next) === key || pending) return;
    if (dirty && !window.confirm("还有未保存的修改。放弃修改并切换笔记？"))
      return;
    setCurrent(
      saved?.find((row) => noteKey(row) === noteKey(next)) ?? newNote(next),
    );
    setMessage("");
  }
  function edit(fields: Partial<Pick<Preference, "rune" | "build" | "notes">>) {
    setCurrent({ ...note, ...fields });
    setMessage("");
  }
  async function persist(remove: boolean) {
    if (pending || !saved) return;
    if (remove && !window.confirm("删除「" + title(note) + "」的笔记？"))
      return;
    setPending(true);
    const row = { ...note, updated: Date.now() };
    try {
      if (remove) await removePreference(owner, row);
      else await writePreference(owner, row);
      const others = saved.filter((n) => noteKey(n) !== key);
      setSaved(remove ? others : [row, ...others]);
      setCurrent(remove ? newNote(row) : row);
      setMessage(remove ? "已删除笔记" : "已保存在此浏览器");
    } catch {
      setMessage("写入失败，修改仍在编辑框中。请检查浏览器存储空间。");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="notebook">
      <aside className="panel noteShelf">
        <header>
          <h2>
            <BookOpen />
            我的笔记
          </h2>
          <small>{saved.length} 条</small>
        </header>
        <p>{name} · 仅保存在此浏览器</p>
        <div>
          {saved.map((row) => (
            <button
              key={noteKey(row)}
              aria-pressed={noteKey(row) === key}
              onClick={() => choose(row)}
            >
              <Portrait id={row.champion} size={34} />
              <span>
                {title(row)}
                <small>
                  {new Date(row.updated).toLocaleDateString("zh-CN")}
                </small>
              </span>
            </button>
          ))}
        </div>
        {!saved.length && (
          <p>按英雄和分路保存第一条笔记，也可以单独记录某个对手的打法。</p>
        )}
      </aside>
      <section className="panel noteEditor">
        <header>
          <Portrait id={note.champion} size={48} square />
          <ChampionSelect
            value={note.champion}
            change={(champion) => choose({ ...note, champion, opponent: "" })}
          />
          <ChampionSelect
            opponent
            value={note.opponent}
            change={(opponent) => choose({ ...note, opponent })}
          />
        </header>
        <Lanes
          role={note.lane}
          setRole={(lane: Role) => choose({ ...note, lane })}
        />
        <section className="preferenceStats">
          <h3>
            近期偏好{" "}
            <small>
              {hero[note.champion].name} · {note.lane} · {sample.games} 场
            </small>
          </h3>
          {sample.games ? (
            <>
              {(["runes", "items"] as const).map((field) => {
                const target = field === "runes" ? "rune" : "build";
                return (
                  <div key={field}>
                    <small>{field === "runes" ? "基石符文" : "终局装备"}</small>
                    {sample[field].slice(0, 6).map((entry) => (
                      <button
                        className="secondary"
                        key={entry.id}
                        title={
                          "添加到" +
                          (target === "rune" ? "符文" : "出装") +
                          "偏好"
                        }
                        disabled={
                          pending ||
                          note[target].split("、").includes(entry.name) ||
                          note[target].length + entry.name.length + 1 > 300
                        }
                        onClick={() =>
                          edit({
                            [target]: [note[target], entry.name]
                              .filter(Boolean)
                              .join("、"),
                          })
                        }
                      >
                        {field === "items" && (
                          <img
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            width="20"
                            height="20"
                            alt=""
                            src={
                              "https://game.gtimg.cn/images/lol/act/img/item/" +
                              entry.id +
                              ".png"
                            }
                            onError={(e) => (e.currentTarget.hidden = true)}
                          />
                        )}
                        {entry.name} · {entry.count} 场{" "}
                        {note[target].split("、").includes(entry.name) ? (
                          <Check size={13} />
                        ) : (
                          <Plus size={13} />
                        )}
                      </button>
                    ))}
                    {!sample[field].length && <small>暂无数据</small>}
                  </div>
                );
              })}
              <p>
                点击添加到偏好。统计当前英雄同分路的所有对局，不区分对手，同一装备每场只计一次。
              </p>
            </>
          ) : (
            <p>近期没有可识别的同英雄、同分路对局。可以直接填写下方笔记。</p>
          )}
        </section>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persist(false);
          }}
        >
          <label>
            符文偏好
            <input
              maxLength={300}
              disabled={pending}
              placeholder="基石符文、副系选择与适用场景"
              value={note.rune}
              onChange={(e) => edit({ rune: e.target.value })}
            />
          </label>
          <label>
            出装偏好
            <input
              maxLength={300}
              disabled={pending}
              placeholder="首件装备、核心装备与备选方案"
              value={note.build}
              onChange={(e) => edit({ build: e.target.value })}
            />
          </label>
          <label>
            对线理解
            <textarea
              rows={4}
              maxLength={3000}
              disabled={pending}
              placeholder="记录换血时机、兵线处理和关键等级…"
              value={note.notes}
              onChange={(e) => edit({ notes: e.target.value })}
            />
          </label>
          <div className="noteActions">
            {existing && (
              <button
                type="button"
                className="plain"
                disabled={pending}
                onClick={() => persist(true)}
              >
                <Trash2 size={15} />
                删除
              </button>
            )}
            <small role="status">
              {message || (dirty ? "尚未保存" : existing ? "已保存" : "新笔记")}
            </small>
            <button className="primary" disabled={blank || !dirty || pending}>
              <Bookmark size={16} />
              保存笔记
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

import { useState } from "react";
import {
  BookOpen,
  ChevronRight,
  Compass,
  FlaskConical,
  Search,
  Sparkles,
} from "lucide-react";
import { expandPool, hero, pools, searchHeroes } from "@/domain/champions";
import { avg, groupBy, items, wr } from "@/domain/games";
import { Recent, GroupSummary } from "./Overview";
import { useWorkspace } from "./context";
import { patchChampion } from "@/domain/patchChampion";
import { Strength } from "./Strength";
import { direction, affectedParts } from "@/domain/direction";
import { Portrait, Select, Rune } from "./ui";

export function Archive() {
  const { current, role } = useWorkspace();
  const [champ, setChamp] = useState("全部英雄");
  const [enemy, setEnemy] = useState("全部对位");
  const [patch, setPatch] = useState("全部版本");
  const [party, setParty] = useState("所有组队");
  const options = (defaultValue: string, field: "champ" | "enemy") => [
    defaultValue,
    ...new Set(current.map((g) => hero[g[field]].name)),
  ];
  const games = current.filter(
    (g) =>
      (champ === "全部英雄" || hero[g.champ].name === champ) &&
      (enemy === "全部对位" || hero[g.enemy].name === enemy) &&
      (patch === "全部版本" || g.patch === patch) &&
      (party === "所有组队" || (party === "组排" ? g.party : !g.party)),
  );
  return (
    <>
      <div className="archiveFilters">
        <Select
          label="我方英雄"
          value={champ}
          options={options("全部英雄", "champ")}
          change={setChamp}
        />
        <Select
          label="对位"
          value={enemy}
          options={options("全部对位", "enemy")}
          change={setEnemy}
        />
        <Select
          label="版本"
          value={patch}
          options={["全部版本", ...new Set(current.map((g) => g.patch))]}
          change={setPatch}
        />
        <Select
          label="组排情况"
          value={party}
          options={["所有组队", "单排", "组排"]}
          change={setParty}
        />
        <small>
          {role} · {games.length} 场{" "}
          {games.length > 0 && " · 胜率 " + wr(games) + "%"}
        </small>
      </div>
      <GroupSummary games={games} />
      <Recent games={games} full />
    </>
  );
}

export function Research({
  initial,
  opponent,
}: {
  initial: string;
  opponent: string;
}) {
  const { current, role, player, records, save, patches } = useWorkspace();
  const groups = groupBy(current, (m) => m.champ);
  const ids = groups.map(([id]) => id);
  const [id, setId] = useState(initial || ids[0] || pools[role][0]);
  const [selectedEnemy, setEnemy] = useState(opponent);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("基石符文");
  const [selectedVersion, setVersion] = useState("全部版本");
  const [pending, setPending] = useState(false);
  const h = hero[id];
  const history = current.filter((g) => g.champ === id);
  const foes = groupBy(history, (m) => m.enemy);
  const enemy = foes.some(([id]) => id === selectedEnemy) ? selectedEnemy : "";
  const version = history.some((g) => g.patch === selectedVersion)
    ? selectedVersion
    : "全部版本";
  const sample = history.filter(
    (g) =>
      (!enemy || g.enemy === enemy) &&
      (version === "全部版本" || version === g.patch),
  );
  const key = ["note", player.id, role, id, enemy || "all", version].join(":");
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(
    null,
  );
  const note = draft?.key === key ? draft.text : records[key] || "";
  const { stretch, familiar } = expandPool(ids, role);
  const results = searchHeroes(query, role).sort(
    (a, b) => historyCount(b.id) - historyCount(a.id),
  );
  function historyCount(id: string) {
    return groups.find(([k]) => id === k)?.[1].length || 0;
  }
  function choose(id: string) {
    setId(id);
    setEnemy("");
    setVersion("全部版本");
    setQuery("");
  }
  const changes = patches.flatMap((p) =>
    p.changes
      .filter((c) => patchChampion(c)?.id === id)
      .map((c) => ({ ...c, version: p.version })),
  );
  const sets = groupBy(sample, (m) =>
    mode === "基石符文" ? m.rune : items[m.purchases[2]?.item] || "未完成",
  );
  return (
    <div className="research">
      <section className="panel library">
        <header>
          <h2>
            <BookOpen />
            {role}英雄
          </h2>
          <small>{results.length} 名</small>
        </header>
        <div className="searchField">
          <Search size={16} />
          <input
            placeholder="名称或拼音"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="libraryList">
          {results.map((ch) => (
            <button
              key={ch.id}
              aria-pressed={ch.id === id}
              onClick={() => choose(ch.id)}
            >
              <Portrait id={ch.id} size={34} />
              {ch.name}
              <small>
                {historyCount(ch.id)
                  ? historyCount(ch.id) + " 场"
                  : ch.traits[0]}
              </small>
            </button>
          ))}
          {!results.length && <p className="empty">该分路暂无匹配英雄。</p>}
        </div>
      </section>
      <div className="stack">
        <section className="panel heroStudy">
          <div className="matchTitle">
            <Portrait id={id} size={56} />
            <div>
              <h2>
                {h.name}
                <small>{h.title}</small>
              </h2>
              <p>
                {h.traits.join(" · ")} · {h.ap ? "魔法" : "物理"}伤害
              </p>
            </div>
            <strong className="heroRate">
              {history.length ? wr(history) + "% 胜率" : "暂无战绩"}
              <small>
                {history.filter((g) => g.win).length} 胜 / {history.length} 场
              </small>
            </strong>
          </div>
          <Strength
            key={id}
            champ={h}
            role={role}
            history={history}
            opponent={enemy || foes[0]?.[0]}
          />
          {changes.length > 0 && (
            <p className="tip">
              <Sparkles size={16} />
              {changes[0].version} · {h.name}
              {direction(changes[0])} · {affectedParts(changes[0])}
            </p>
          )}
        </section>
        {current.length > 0 && (
          <section className="panel">
            <header>
              <h2>
                <Compass />
                英雄池补强
              </h2>
              <small>
                以近 {current.length} 场{role}为依据
              </small>
            </header>
            <div className="twoChoices">
              {[stretch, familiar].map(
                (rec, i) =>
                  rec && (
                    <button key={rec.id} onClick={() => choose(rec.id)}>
                      <Portrait id={rec.id} size={46} />
                      <div>
                        <small>{i ? "容易上手" : "只练一个"}</small>
                        <b>{hero[rec.id].name}</b>
                        <span>
                          {i
                            ? "共同特点 · " +
                              (rec.shared.join("、") || "相同位置")
                            : "补充 " +
                              ([
                                ...rec.newTools,
                                rec.freshDamage
                                  ? hero[rec.id].ap
                                    ? "法术输出"
                                    : "物理输出"
                                  : "",
                              ]
                                .filter(Boolean)
                                .join("、") || "分路选择")}
                        </span>
                      </div>
                      <ChevronRight size={17} />
                    </button>
                  ),
              )}
            </div>
          </section>
        )}
        <section className="panel">
          <header>
            <h2>
              <FlaskConical />
              对线实验室
            </h2>
            <small>样本 {sample.length} 场</small>
          </header>
          <div className="archiveFilters">
            <Select
              label="选择对位"
              value={enemy ? hero[enemy].name : "所有对位"}
              options={["所有对位", ...foes.map(([e]) => hero[e].name)]}
              change={(name) =>
                setEnemy(foes.find(([e]) => hero[e].name === name)?.[0] || "")
              }
            />
            <Select
              label="版本"
              options={["全部版本", ...new Set(history.map((m) => m.patch))]}
              value={version}
              change={setVersion}
            />
            <Select
              label="对比维度"
              value={mode}
              options={["基石符文", "第一件大装"]}
              change={setMode}
            />
          </div>
          {sample.length > 0 ? (
            <div className="tableScroll">
              <table>
                <thead>
                  <tr>
                    <th>{mode}</th>
                    <th>场次</th>
                    <th>胜率</th>
                    <th>10 分经济差</th>
                    <th>10 分补刀差</th>
                    <th>首件耗时</th>
                  </tr>
                </thead>
                <tbody>
                  {sets.map(([name, games]) => (
                    <tr key={name}>
                      <td>
                        {mode === "基石符文" ? <Rune name={name} /> : name}
                      </td>
                      <td>{games.length}</td>
                      <td>{wr(games)}%</td>
                      <td>{avg(games, (g) => g.gold10).toFixed(0)}</td>
                      <td>{avg(games, (g) => g.cs10).toFixed(1)}</td>
                      <td>
                        {avg(games, (g) => g.purchases[2].minute).toFixed(1)} 分
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">这个条件下暂无对局，可以先记下练习计划。</p>
          )}
          <div className="note">
            <label htmlFor="note">
              {h.name}
              {enemy ? " 对阵 " + hero[enemy].name : ""} · {version}笔记
            </label>
            <textarea
              id="note"
              value={note}
              onChange={(e) => setDraft({ key, text: e.target.value })}
              maxLength={1200}
              placeholder="记下回城时机、换血习惯或下一局想试的符文…"
            />
            <button
              className="primary"
              disabled={pending || note === (records[key] || "")}
              onClick={async () => {
                setPending(true);
                await save(key, note);
                setPending(false);
              }}
            >
              {pending ? "保存中" : "保存笔记"}
            </button>
          </div>
        </section>
        {!!sample.length && <Recent games={sample} full />}
      </div>
    </div>
  );
}

import { useState } from "react";
import {
  Bookmark,
  ChartSpline,
  CopyPlus,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Undo2,
  X,
} from "lucide-react";
import { hero, roles, searchHeroes, type Role } from "@/domain/champions";
import {
  assign,
  outlook,
  practice,
  select,
  sequence,
  suggest,
  teams,
  type Side,
} from "@/domain/draft";
import { wr } from "@/domain/games";
import { Line, Portrait, Select } from "./ui";
import { useWorkspace } from "./context";

function PickArt({ id }: { id: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <Portrait id={id} size={118} square />
  ) : (
    <img
      className="pickArt"
      alt={hero[id].name}
      referrerPolicy="no-referrer"
      src={
        "https://ddragon.leagueoflegends.com/cdn/img/champion/loading/" +
        id +
        "_0.jpg"
      }
      onError={() => setFailed(true)}
    />
  );
}

function Slots({
  side,
  actions,
  preview,
}: {
  side: Side;
  actions: string[];
  preview: string;
}) {
  const state = teams(actions);
  const list = state[side];
  const banned = state.bans[side];
  const mapped = assign(list);
  const step = sequence[actions.length];
  const current = step?.side === side ? step.kind : null;
  const team = side === "blue" ? "蓝方" : "红方";
  return (
    <div className={"slots " + side}>
      <header>
        <div className="bans" aria-label={team + "禁用"}>
          {roles.map((r, i) => {
            const active = current === "ban" && i === banned.length;
            const id = banned[i] || (active && preview);
            return (
              <span
                key={r}
                className={active ? "next" : ""}
                title={id ? hero[id].name : "禁用位 " + (i + 1)}
              >
                {id ? <Portrait id={id} size={32} square /> : <i />}
              </span>
            );
          })}
        </div>
        <h3>
          {team}
          <small>{list.length} / 5</small>
        </h3>
      </header>
      <div className="pickList" aria-label={team + "阵容"}>
        {roles.map((r, i) => {
          const active = current === "pick" && i === list.length;
          const id = list[i] || (active && preview);
          return (
            <div key={r} className={"pick " + (active ? "next" : "")}>
              {id ? (
                <>
                  <PickArt key={id} id={id} />
                  <div>
                    <b>{hero[id].name}</b>
                    <small>
                      {active
                        ? "预选"
                        : roles.find((role) => mapped[role] === id) ||
                          "位置冲突"}
                    </small>
                  </div>
                </>
              ) : (
                <span>
                  {active ? "选人中" : (side === "blue" ? "B" : "R") + (i + 1)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
function Report({ moves, title }: { moves: string[]; title: string }) {
  const { blue, red, blueRate } = outlook(moves);
  const done = moves.length === sequence.length;
  const state = teams(moves);
  const even = state.blue.length === state.red.length;
  const tension = blue.growth.map((n, i) => n - red.growth[i]);
  const strongest = tension.indexOf(Math.max(...tension));
  return (
    <div className="report">
      <header>
        <h3>{title}</h3>
        <small>
          {done
            ? "最终阵容 · 胜率估算"
            : even
              ? "阶段阵容 · 相对评分"
              : "选人数不等，暂缓比较"}
        </small>
      </header>
      {even && (
        <>
          <div className="split">
            <b>{blueRate}%</b>
            <b>{100 - blueRate}%</b>
          </div>
          <div className="balance">
            <i style={{ width: blueRate + "%" }} />
          </div>
        </>
      )}
      {(["blue", "red"] as Side[]).map((side) => {
        const view = side === "blue" ? blue : red;
        return (
          <div key={side} className={"teamLine " + side}>
            <div>
              {state[side].map((id) => (
                <Portrait key={id} id={id} size={28} />
              ))}
            </div>
            <p>
              {side === "blue" ? "蓝方" : "红方"} ·{" "}
              {view.needs.length
                ? "仍缺 " + view.needs.join("、")
                : "阵容关键能力齐全"}
              {view.filled < state[side].length ? " · 分路重叠" : ""}
            </p>
          </div>
        );
      })}
      {done && (
        <>
          <p className="tip">
            蓝方相对强势窗口约在 {(strongest + 1) * 5} 分钟。
            {blue.traits.has("开团")
              ? "有先手条件，可围绕关键资源组织。"
              : "先手有限，可优先考虑反打。"}
          </p>
          <div className="legend">
            <span>蓝方成长</span>
            <span>红方成长</span>
          </div>
          <Line
            values={blue.growth}
            other={red.growth}
            labels={["5 分", "10", "15", "20", "25", "30+"]}
          />
        </>
      )}
    </div>
  );
}
function Divergence({ a, b }: { a: string[]; b: string[] }) {
  const { games } = useWorkspace();
  const pivot = a.findIndex((id, i) => i < b.length && b[i] !== id);
  if (pivot < 0) return null;
  const step = sequence[pivot];
  const target = step.side === "blue" ? "red" : "blue";
  const first = a.slice(0, pivot + 1);
  const second = b.slice(0, pivot + 1);
  const answers = (line: string[]) =>
    suggest(line, target, games).map((rec) => hero[rec.id].name);
  const left = answers(first),
    right = answers(second);
  const added = hero[b[pivot]].traits.filter(
    (t) => !hero[a[pivot]].traits.includes(t),
  );
  const lost = hero[a[pivot]].traits.filter(
    (t) => !hero[b[pivot]].traits.includes(t),
  );
  return (
    <div className="fork">
      <b>
        第 {pivot + 1} 手 · {step.kind === "pick" ? "改选" : "改禁"}{" "}
        {hero[b[pivot]].name}
      </b>
      <p>
        A 选项 {hero[a[pivot]].name}，当前选项 {hero[b[pivot]].name}。
      </p>
      {step.kind === "pick" && (
        <p>
          该手新增 {added.join("、") || "相同标签"}，放弃{" "}
          {lost.join("、") || "无"}。
        </p>
      )}
      {left.length > 0 && (
        <>
          <p>A 的潜在回应 · {left.join("、")}</p>
          <p>当前潜在回应 · {right.join("、")}</p>
        </>
      )}
    </div>
  );
}
export function Draft() {
  const { games, records, save, player } = useWorkspace();
  const key = "draft:" + player.id;
  function restore(field: string) {
    try {
      const raw: unknown = JSON.parse(records[key + field] || "[]");
      if (Array.isArray(raw))
        return raw.reduce<string[]>((acc, id) => select(acc, id), []);
    } catch {
      return [];
    }
    return [];
  }
  const [actions, setActions] = useState<string[]>(() => restore(""));
  const [branch, setBranch] = useState<string[]>(() => restore(":branch"));
  const [query, setQuery] = useState("");
  const [lane, setLane] = useState("全部分路");
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const step = sequence[actions.length];
  const state = teams(actions);
  const options = searchHeroes(
    query,
    lane === "全部分路" ? undefined : (lane as Role),
  );
  const sim = preview ? select(actions, preview) : actions;
  const nextStep = sequence[sim.length];
  const proposing = nextStep?.kind === "ban";
  const sideToConsider = proposing
    ? nextStep.side === "blue"
      ? "red"
      : "blue"
    : nextStep?.side;
  const recs = sideToConsider ? suggest(sim, sideToConsider, games) : [];
  const response =
    step?.kind === "pick" && step.side === "blue"
      ? suggest(sim, "red", games)
      : [];
  function replace(moves: string[]) {
    setActions(moves);
    setQuery("");
    setPreview("");
    setLane("全部分路");
  }
  async function persist(moves: string[], field = "") {
    setSaving(true);
    const saved = await save(key + field, JSON.stringify(moves));
    if (field && saved) setBranch(moves);
    setSaving(false);
  }
  function contextFor(id: string, side: Side) {
    if (side === "red") return "";
    const map = assign([...state.blue, id]);
    const lane = roles.find((r) => map[r] === id);
    if (!lane) return "";
    const foe = assign(state.red)[lane];
    const sample = games.filter(
      (g) => g.champ === id && g.role === lane && (!foe || g.enemy === foe),
    );
    return sample.length
      ? lane +
          (foe ? " 对 " + hero[foe].name : "") +
          " · " +
          sample.length +
          " 场 / " +
          wr(sample) +
          "%"
      : "";
  }
  return (
    <div className="stack draftWorkspace">
      <div className="draftTools">
        <h1>BP 沙盘</h1>
        <button className="secondary" onClick={() => replace(practice.slice())}>
          载入示例局
        </button>
        <button
          className="secondary"
          disabled={!actions.length}
          onClick={() => replace(actions.slice(0, -1))}
        >
          <Undo2 size={15} />
          撤销
        </button>
        <button
          className="secondary"
          disabled={!actions.length}
          onClick={() => replace([])}
        >
          <RotateCcw size={15} />
          重开
        </button>
        <button
          className="secondary"
          disabled={!actions.length || saving}
          onClick={() => persist(actions, ":branch")}
        >
          <CopyPlus size={15} />
          保留为方案 A
        </button>
        <button
          className="primary"
          disabled={saving}
          onClick={() => persist(actions)}
        >
          <Bookmark size={15} />
          保存进度
        </button>
      </div>
      <section className="draft">
        <div className="chooser" data-side={step?.side}>
          <header>
            <h2 aria-live="polite">
              <Swords />
              {step
                ? (step.side === "blue" ? "蓝方" : "红方") +
                  (step.kind === "pick" ? "选择英雄" : "禁用英雄")
                : "BP 已完成"}
            </h2>
            <small>
              竞技征召 · {actions.length} / {sequence.length}
            </small>
          </header>
          {step && (
            <>
              <div className="draftFilters">
                <div className="searchField">
                  <Search size={16} />
                  <input
                    placeholder="搜索英雄"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <Select
                  label="筛选分路"
                  value={lane}
                  change={setLane}
                  options={["全部分路", ...roles]}
                />
              </div>
              <div className="tiles" key={query + lane}>
                {options.map((h) => (
                  <button
                    key={h.id}
                    disabled={actions.includes(h.id)}
                    aria-pressed={preview === h.id}
                    onClick={() => setPreview(h.id)}
                  >
                    <Portrait id={h.id} size={47} square />
                    <small>{h.name}</small>
                  </button>
                ))}
                {!options.length && <p>没有结果</p>}
              </div>
              <div className="confirm">
                {preview ? (
                  <button className="plain" onClick={() => setPreview("")}>
                    {hero[preview].name}
                    <X size={14} />
                  </button>
                ) : (
                  <small>点选英雄预演这一手</small>
                )}
                <button
                  disabled={!preview}
                  className="primary"
                  onClick={() => replace(select(actions, preview))}
                >
                  {step.kind === "pick" ? "确认选择" : "确认禁用"}
                </button>
              </div>
            </>
          )}
        </div>
        <div className="draftStage">
          <Slots side="blue" actions={actions} preview={preview} />
          <div className="versusMark" aria-hidden="true">
            <span className="mark" />
            <b>VS</b>
            <small>
              {!step ? "已完成" : actions.length < 12 ? "第一轮" : "第二轮"}
            </small>
          </div>
          <Slots side="red" actions={actions} preview={preview} />
        </div>
      </section>
      {!step && (
        <section className="panel">
          <Report title="双方阵容报告" moves={actions} />
        </section>
      )}
      <div className="comparison">
        <section className="panel">
          <header>
            <h2>
              <Sparkles />
              {proposing
                ? "可考虑禁用"
                : sideToConsider === "red"
                  ? "对方可能选择"
                  : sideToConsider
                    ? "我方候选"
                    : "本轮分析"}
            </h2>
            <small>
              {preview
                ? "模拟锁定 " + hero[preview].name + " 后"
                : "依据分路与阵容缺口"}
            </small>
          </header>
          {recs.map((rec) => (
            <button
              key={rec.id}
              disabled={!!preview}
              className="rec"
              onClick={() => setPreview(rec.id)}
            >
              <Portrait id={rec.id} />
              <div>
                <b>{hero[rec.id].name}</b>
                <small>{rec.reasons.join(" · ")}</small>
                {!proposing && sideToConsider === "blue" && (
                  <small className="mint">{contextFor(rec.id, "blue")}</small>
                )}
              </div>
            </button>
          ))}
          {!!response.length && sideToConsider !== "red" && (
            <p>对方可选 · {response.map((r) => hero[r.id].name).join("、")}</p>
          )}
          {preview && step && (
            <p className="tip">
              {step.kind === "pick"
                ? contextFor(preview, step.side) || "该位置没有相同对位样本"
                : "禁用后双方均无法选择 " + hero[preview].name}
            </p>
          )}
          {!step && !preview && (
            <p>
              共完成 10 次禁用和 10
              次选人。点击下方历史中的任意一手，可以回到该手之前重新选择。
            </p>
          )}
          <div className="timeline">
            {actions.map((id, i) => (
              <button
                key={id}
                title={"回到第 " + (i + 1) + " 手前 · " + hero[id].name}
                onClick={() => replace(actions.slice(0, i))}
              >
                <Portrait id={id} size={28} square />
                <small>{i + 1}</small>
              </button>
            ))}
          </div>
        </section>
        <section className="panel">
          <header>
            <h2>
              <ChartSpline />
              方案对照
            </h2>
            {branch.length > 0 && (
              <button className="plain" onClick={() => replace(branch)}>
                载入 A
              </button>
            )}
          </header>
          {branch.length > 0 && <Divergence a={branch} b={sim} />}
          {branch.length > 0 && (
            <Report
              moves={branch}
              title={"方案 A · " + branch.length + " 手"}
            />
          )}
          {!sim.length ? (
            <p>可以从空白 BP 开始，或载入示例局，比较两手选择对阵容的影响。</p>
          ) : step ? (
            <Report
              moves={sim}
              title={preview ? "预演 · " + hero[preview].name : "当前方案"}
            />
          ) : (
            <p>
              当前方案已完成，双方强势窗口见上方报告。
              {!branch.length &&
                "保留为方案 A 后，点击历史中的一手即可试选其他英雄。"}
            </p>
          )}
          <p className="fine">
            规则估算依据分路覆盖、前排、保护、开团、持续输出和伤害类型。百分比仅表达模型倾向，尚未用真实比赛校准。
          </p>
        </section>
      </div>
    </div>
  );
}

import { useState } from "react";
import {
  Activity,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  History,
  Radar,
  ScanFace,
  Users,
} from "lucide-react";
import { avg, groupBy, kda, wr, type Game } from "@/domain/games";
import { hero, type Role } from "@/domain/champions";
import { useWorkspace } from "./context";
import { Line, Modal, PartyBadge, Portrait } from "./ui";

const rating = (m: Game) =>
  Math.round(
    Math.min(
      99,
      43 +
        Number(m.win) * 12 +
        Math.min(kda(m) * 2.8, 18) +
        m.kp * 0.18 +
        Math.max(-10, Math.min(10, m.gold10 / 90)),
    ),
  );
function metrics(role: Role) {
  return [
    { label: "综合评分", unit: "", read: rating },
    { label: "胜率", unit: "%", read: (m: Game) => Number(m.win) * 100 },
    { label: "KDA", unit: "", read: kda },
    role === "辅助"
      ? {
          label: "视野 / 分",
          unit: "",
          read: (m: Game) => m.vision / m.minutes,
        }
      : { label: "补刀 / 分", unit: "", read: (m: Game) => m.cs / m.minutes },
    { label: "参团率", unit: "%", read: (m: Game) => m.kp },
  ];
}
function Trend() {
  const { role, current, previous, count } = useWorkspace();
  const [metric, setMetric] = useState(0);
  const [about, setAbout] = useState(false);
  const options = metrics(role);
  const active = options[metric];
  const series = (games: Game[]) => {
    const ordered = [...games].reverse();
    return ordered.map((m, i) =>
      active.unit === "%" && metric === 1
        ? avg(ordered.slice(0, i + 1), active.read)
        : active.read(m),
    );
  };
  const now = series(current),
    before = series(previous);
  const high =
    active.unit === "%"
      ? 100
      : metric === 0
        ? 100
        : Math.ceil(Math.max(...now, ...before) / 4) * 4;
  const low = metric === 0 ? 20 : 0;
  return (
    <section className="panel trend">
      <header>
        <h2>
          <ChartNoAxesCombined />
          表现趋势
          <button
            className="plain info"
            onClick={() => setAbout(true)}
            aria-label="查看指标说明"
          >
            <CircleHelp size={15} />
          </button>
        </h2>
        <div className="legend">
          <span>近 {count} 场</span>
          <span>前 {count} 场</span>
        </div>
      </header>
      <div className="metrics">
        {options.map((o, i) => {
          const v = avg(current, o.read),
            delta = v - avg(previous, o.read);
          const decimals = o.unit ? 0 : i === 2 ? 2 : 1;
          return (
            <button
              key={o.label}
              aria-pressed={i === metric}
              onClick={() => setMetric(i)}
            >
              <span>{o.label}</span>
              <b>
                {v.toFixed(decimals)}
                {o.unit}
              </b>
              <small className={delta >= 0 ? "mint" : "coral"}>
                {delta >= 0 ? "▲ " : "▼ "}
                {Math.abs(delta).toFixed(decimals)}
                {o.unit && " pp"}
              </small>
            </button>
          );
        })}
      </div>
      <Line
        values={now}
        other={before}
        interactive
        max={high}
        suffix={active.unit}
        min={low}
        labels={[
          "第 1 场",
          Math.round(count / 4) + "",
          Math.round(count / 2) + "",
          Math.round(count * 0.75) + "",
          "第 " + count + " 场",
        ]}
      />
      {about && (
        <Modal title="同位置比较规则" close={() => setAbout(false)}>
          <p>
            当前只统计{role}。按时间倒序筛选该分路最近 {count} 场，与更早的{" "}
            {count} 场对比。折线从较早的比赛向最近的比赛排列。
          </p>
          <p>
            综合评分为演示公式。基础 43 分，胜利加 12 分，KDA × 2.8（上限
            18），参团百分数 × 0.18，10 分钟经济差 ÷ 90（上下限 ±10），总分最高
            99。
          </p>
          <p>
            KDA 取逐场均值，死亡为 0 时按 1 计算。胜率曲线为累计值，pp
            表示百分点。其余曲线为单场数值。
          </p>
        </Modal>
      )}
    </section>
  );
}
export function PoolList() {
  const { current, study, navigate } = useWorkspace();
  return (
    <section className="panel pool">
      <header>
        <h2>
          <ScanFace />
          常用英雄
        </h2>
        <button className="plain" onClick={() => navigate("英雄研究")}>
          英雄池分析
          <ChevronRight size={15} />
        </button>
      </header>
      <div className="poolLabels">
        <span>英雄</span>
        <span>场次</span>
        <span>胜率</span>
        <span>KDA</span>
      </div>
      {groupBy(current, (m) => m.champ)
        .slice(0, 5)
        .map(([id, games]) => (
          <button className="poolRow" key={id} onClick={() => study(id)}>
            <span>
              <Portrait id={id} size={38} />
              {hero[id].name}
            </span>
            <span>{games.length}</span>
            <span className={wr(games) >= 50 ? "mint" : "coral"}>
              {wr(games)}%
              <i>
                <em style={{ width: wr(games) + "%" }} />
              </i>
            </span>
            <span>{avg(games, kda).toFixed(2)}</span>
          </button>
        ))}
    </section>
  );
}
function RecordSummary({
  games,
  party,
  select,
}: {
  games: Game[];
  party: boolean;
  select: (value: boolean) => void;
}) {
  return (
    <div className="recordSummary" aria-label="切换战绩范围">
      {[games, games.filter((g) => g.party)].map((sample, i) => {
        const wins = sample.filter((g) => g.win).length;
        const Icon = i ? Users : History;
        return (
          <button
            key={i}
            aria-pressed={party === !!i}
            onClick={() => select(!!i)}
          >
            <span>
              <Icon size={17} />
              {i ? "组排战绩" : "个人战绩"}
            </span>
            <b>{sample.length ? wr(sample) + "%" : "—"}</b>
            <small>
              {wins} 胜 {sample.length - wins} 负
            </small>
          </button>
        );
      })}
    </div>
  );
}

export function Recent({
  games,
  full = false,
}: {
  games: Game[];
  full?: boolean;
}) {
  const { navigate, detail, role } = useWorkspace();
  const [party, select] = useState(false);
  const matches = party ? games.filter((g) => g.party) : games;
  const [expanded, setExpanded] = useState(false);
  const visible = full || expanded ? matches : matches.slice(0, 12);
  return (
    <section className="panel recent">
      {!full && (
        <RecordSummary
          games={games}
          party={party}
          select={(value) => {
            select(value);
            setExpanded(false);
          }}
        />
      )}
      <header>
        <h2>
          {full ? (
            <>
              <History />
              近期对局
            </>
          ) : (
            <>
              {role} · {party ? "组排" : "全部"} {matches.length} 场
            </>
          )}
        </h2>
        {!full && (
          <button className="plain" onClick={() => navigate("对局档案")}>
            对局档案 <ChevronRight size={16} />
          </button>
        )}
      </header>
      {party && (
        <p className="partyHint">
          仅展示与好友组排的个人记录，暂未接入双方全队数据。
        </p>
      )}
      {visible.map((game) => (
        <button
          className={"gameRow " + (game.win ? "win" : "loss")}
          onClick={() => detail(game)}
          key={game.id}
        >
          <span className="result">
            {game.win ? "胜利" : "失败"}
            <small>{game.minutes} 分钟</small>
            {game.party && <PartyBadge partner={game.party} />}
          </span>
          <span className="versus">
            <Portrait id={game.champ} size={40} />
            <small>vs</small>
            <Portrait id={game.enemy} size={32} />
          </span>
          <span>
            {game.kills} / {game.deaths} / {game.assists}
            <small>{kda(game).toFixed(2)} KDA</small>
          </span>
          {!full && (
            <span className="laneDelta">
              <span className={game.gold10 >= 0 ? "mint" : "coral"}>
                {game.gold10 > 0 ? "+" : ""}
                {game.gold10}
              </span>
              <small>10 分经济差</small>
            </span>
          )}
          <span className="demoPosition">{game.role}</span>
          <span className="gameMeta">
            {party && game.party}
            <small>{game.patch}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {!full && matches.length > 12 && (
        <button
          className="plain showMatches"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded
            ? "收起对局"
            : "再看 " + (matches.length - visible.length) + " 场"}
        </button>
      )}
      {!matches.length && <p className="empty">该筛选条件下暂无对局。</p>}
    </section>
  );
}
export function GroupSummary({ games }: { games: Game[] }) {
  const { role } = useWorkspace();
  const group = games.filter((m) => m.party);
  if (!group.length) return null;
  const partner = groupBy(group, (m) => m.party!)[0];
  return (
    <div className="party">
      <Users size={18} />
      <span>
        {role}与 {partner[0]} 组排 {partner[1].length} 场，胜率 {wr(partner[1])}
        %。
        {avg(partner[1], (m) => m.gold10) < 0
          ? "可以一起回看前 10 分钟的对线节奏。"
          : "可以一起复盘领先后的资源转化。"}
      </span>
    </div>
  );
}
function StyleProfile() {
  const { current, previous, role } = useWorkspace();
  const stats = (games: Game[]) =>
    [
      avg(games, (g) => 50 + g.gold10 / 20),
      avg(games, (g) => g.kp),
      avg(games, (g) => 100 - g.deaths * 7),
      avg(games, (g) => (g.vision / g.minutes) * (role === "辅助" ? 30 : 70)),
      avg(games, (g) => g.dmg / g.minutes / (role === "辅助" ? 6 : 12)),
      avg(games, (g) =>
        role === "辅助" ? g.assists * 4 : (g.cs / g.minutes) * 10,
      ),
    ].map((v) => Math.max(0, Math.min(100, v)));
  const data = stats(current);
  const names = [
    "对线",
    "协作",
    "生存",
    "视野",
    "输出",
    role === "辅助" ? "助攻" : "发育",
  ];
  function xy(i: number, v: number) {
    return [
      160 + Math.sin((Math.PI * i) / 3) * v,
      120 - Math.cos((Math.PI * i) / 3) * v,
    ].map((n) => Math.round(n * 100) / 100);
  }
  const poly = (list: number[]) =>
    list.map((v, i) => xy(i, v * 0.88).join(",")).join(" ");
  return (
    <section className="panel style">
      <header>
        <h2>
          <Radar />
          打法画像
        </h2>
        <small>{role} · 相对评分</small>
      </header>
      <svg
        viewBox="0 0 320 240"
        role="img"
        aria-label={names.map((n, i) => n + Math.round(data[i])).join(" ")}
      >
        {[25, 50, 75, 100].map((v) => (
          <polygon
            key={v}
            points={poly(names.map(() => v))}
            fill="none"
            stroke="#303b49"
          />
        ))}
        {names.map((name, i) => {
          const [x, y] = xy(i, 88);
          const [tx, ty] = xy(i, 111);
          return (
            <g key={name}>
              <line x1="160" y1="120" x2={x} y2={y} stroke="#303b49" />
              <text x={tx} y={ty + 5} textAnchor="middle">
                {name} {Math.round(data[i])}
              </text>
            </g>
          );
        })}
        <polygon
          points={poly(stats(previous))}
          stroke="#8292ad"
          fill="#8497bd15"
          strokeDasharray="4 4"
        />
        <polygon
          points={poly(data)}
          stroke="#42e8ba"
          fill="#42e8ba30"
          strokeWidth="2"
        />
      </svg>
      <p className="tip">
        <Activity size={18} />
        当前{role}的优势在于{names[data.indexOf(Math.max(...data))]}
        ，建议重点复盘{names[data.indexOf(Math.min(...data))]}表现。
      </p>
    </section>
  );
}
export function Overview() {
  const { current, player, role, count } = useWorkspace();
  return (
    <div className="dashboard">
      <Recent key={player.id + role + count} games={current} />
      <aside className="overviewStats">
        <Trend />
        <PoolList />
        <StyleProfile />
      </aside>
    </div>
  );
}

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  X,
  Trophy,
  Shield,
  Swords,
  WandSparkles,
  Crosshair,
  Trees,
  HeartHandshake,
} from "lucide-react";
import { hero, roles, type Role } from "@/domain/champions";
import { items, keystones, type Game } from "@/domain/games";

export function Portrait({
  id,
  size = 44,
  square = false,
}: {
  id: string;
  size?: number;
  square?: boolean;
}) {
  const [error, setError] = useState("");
  return (
    <span
      className={"portrait" + (square ? " square" : "")}
      style={{ width: size, height: size }}
      title={hero[id]?.name}
    >
      {error === id ? (
        hero[id]?.name.slice(0, 2)
      ) : (
        <img
          src={
            "https://game.gtimg.cn/images/lol/act/img/champion/" + id + ".png"
          }
          alt={hero[id]?.name}
          onError={() => setError(id)}
        />
      )}
    </span>
  );
}
export function Inventory({ game }: { game: Game }) {
  return (
    <div className="gear">
      {game.gear.map((id) => (
        <span key={id} title={items[id]}>
          <img
            alt={items[id]}
            src={"https://game.gtimg.cn/images/lol/act/img/item/" + id + ".png"}
            onError={(e) => (e.currentTarget.hidden = true)}
          />
          <small>{items[id]?.[0]}</small>
        </span>
      ))}
    </div>
  );
}
export function Rune({ name }: { name: string }) {
  return (
    <span className="rune">
      <img
        src={
          "https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/" +
          keystones[name] +
          ".png"
        }
        alt=""
        onError={(e) => (e.currentTarget.hidden = true)}
      />
      {name}
    </span>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialogBody">
        <header>
          <h2>{title}</h2>
          <button aria-label="关闭" className="icon" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Select({
  value,
  options,
  change,
  label,
}: {
  value: string;
  options: string[];
  change: (value: string) => void;
  label: string;
}) {
  return (
    <label className="select">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <ChevronDown size={16} />
    </label>
  );
}
export function Lanes({
  role,
  setRole,
}: {
  role: Role;
  setRole: (role: Role) => void;
}) {
  const icons = [Swords, Trees, WandSparkles, Crosshair, HeartHandshake];
  return (
    <div className="lanes">
      {roles.map((name, i) => {
        const Icon = icons[i];
        return (
          <button
            key={name}
            aria-pressed={role === name}
            onClick={() => setRole(name)}
          >
            <Icon size={17} />
            {name}
          </button>
        );
      })}
    </div>
  );
}
export function Line({
  values,
  other,
  labels,
  max = 100,
  min = 0,
  suffix = "",
  interactive = false,
  minutes,
}: {
  values: number[];
  other?: number[];
  labels: string[];
  max?: number;
  min?: number;
  suffix?: string;
  interactive?: boolean;
  minutes?: {
    events: { minute: number; label: string }[];
    compare: string;
    window: { start: number; end: number } | null;
  };
}) {
  const uid = useId().replaceAll(":", "");
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => (i * 600) / Math.max(1, values.length - 1);
  const y = (v: number) => 145 - (140 * (v - min)) / (max - min || 1);
  const points = (list: number[]) => list.map((v, i) => [x(i), y(v)]);
  const path = (list: number[]) =>
    points(list)
      .map(([cx, cy], i) => (i ? "L" : "M") + cx + "," + cy)
      .join(" ");
  const steps = Array.from(
    { length: 5 },
    (_, i) => max - ((max - min) * i) / 4,
  );
  const index = hover !== null && hover < values.length ? hover : null;
  return (
    <div className="plot">
      <div className="yaxis">
        {steps.map((v, i) => (
          <span key={i}>
            {+v.toFixed(1)}
            {suffix}
          </span>
        ))}
      </div>
      <div
        className="plotMain"
        tabIndex={minutes ? 0 : undefined}
        role={minutes ? "slider" : undefined}
        aria-label={minutes ? "查看每分钟模拟强度" : undefined}
        aria-valuemin={minutes ? 0 : undefined}
        aria-valuemax={minutes ? values.length - 1 : undefined}
        aria-valuenow={minutes ? (index ?? 0) : undefined}
        aria-valuetext={
          minutes
            ? (index ?? 0) +
              " 分钟，强度 " +
              values[index ?? 0] +
              (other ? "，" + minutes.compare + " " + other[index ?? 0] : "")
            : undefined
        }
        onFocus={() => {
          if (minutes) setHover((i) => i ?? 0);
        }}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (!minutes) return;
          const from = index ?? 0;
          const next: Record<string, number> = {
            ArrowLeft: from - 1,
            ArrowDown: from - 1,
            ArrowRight: from + 1,
            ArrowUp: from + 1,
            Home: 0,
            End: values.length - 1,
          };
          if (Object.hasOwn(next, e.key)) {
            e.preventDefault();
            setHover(Math.max(0, Math.min(values.length - 1, next[e.key])));
          }
        }}
        onPointerMove={(e) => {
          if (!interactive) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setHover(
            Math.max(
              0,
              Math.min(
                values.length - 1,
                Math.round(
                  ((e.clientX - rect.left) / rect.width) * (values.length - 1),
                ),
              ),
            ),
          );
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") setHover(null);
        }}
      >
        <svg
          preserveAspectRatio="none"
          viewBox="0 0 600 150"
          role="img"
          aria-label={"曲线 " + values.map((v) => v.toFixed(1)).join("、")}
        >
          <defs>
            <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#34dbac" stopOpacity=".27" />
              <stop offset="1" stopColor="#34dbac" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {steps.map((v, i) => (
            <line
              key={i}
              x1="0"
              x2="600"
              y1={y(v)}
              y2={y(v)}
              stroke="#2c3541"
              strokeDasharray="3 4"
            />
          ))}
          {minutes?.window && (
            <rect
              x={x(minutes.window.start)}
              width={x(minutes.window.end) - x(minutes.window.start)}
              y="0"
              height="150"
              fill="#41e8b512"
              stroke="#41e8b546"
              strokeDasharray="4 3"
            />
          )}
          {other && (
            <path
              className="oldLine"
              d={path(other)}
              fill="none"
              strokeWidth="2"
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={path(values) + " L600,150 L0,150 Z"}
            fill={"url(#" + uid + ")"}
          />
          {minutes?.events.map((e) => (
            <line
              key={e.label}
              x1={x(e.minute)}
              x2={x(e.minute)}
              y1={y(values[e.minute])}
              y2={150}
              stroke="#51d7b675"
              strokeDasharray="3 4"
            />
          ))}
          <path
            d={path(values)}
            stroke="#41e8b5"
            strokeWidth="2.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            fill="none"
          />
        </svg>
        {values.map((v, i) =>
          !minutes ||
          index === i ||
          minutes.events.some((e) => e.minute === i) ? (
            <i
              key={i}
              className={
                "dot " +
                (i === index || i === values.length - 1 ? "selected" : "")
              }
              style={{ left: x(i) / 6 + "%", top: y(v) / 1.5 + "%" }}
            />
          ) : null,
        )}
        {index !== null && (
          <div
            className="tooltip"
            style={{ left: Math.min(84, Math.max(15, x(index) / 6)) + "%" }}
          >
            {minutes ? index + " 分钟" : "第 " + (index + 1) + " 场"} ·{" "}
            {+values[index].toFixed(2)}
            {suffix}
            {other && (
              <small>
                {minutes?.compare || "对照"} {+other[index].toFixed(2)}
                {suffix}
              </small>
            )}
            {minutes?.events
              .filter((e) => e.minute === index)
              .map((e) => (
                <small className="mint" key={e.label}>
                  {e.label}
                </small>
              ))}
          </div>
        )}
      </div>
      <div className="xaxis">
        {labels.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
    </div>
  );
}
export function PartyBadge({ partner }: { partner: string }) {
  return (
    <span className="partyBadge" title={"与 " + partner + " 组排"}>
      组排
    </span>
  );
}

export function MatchDetail({
  game: g,
  close,
  study,
}: {
  game: Game;
  close: () => void;
  study: (g: Game) => void;
}) {
  const format = (v: number) => (v > 0 ? "+" : "") + v;
  return (
    <Modal title="对局详情" close={close}>
      <div className="matchTitle">
        <Portrait id={g.champ} size={58} />
        <div>
          <h3>
            {hero[g.champ].name} 对阵 {hero[g.enemy].name}
          </h3>
          <p>
            {g.patch} · {g.role} · {g.minutes} 分钟
            {g.party && (
              <>
                {" "}
                · <PartyBadge partner={g.party} /> {g.party}
              </>
            )}
          </p>
        </div>
        <strong className={g.win ? "mint" : "coral"}>
          {g.win ? "胜利" : "失败"}
        </strong>
      </div>
      <div className="detailStats">
        {[
          ["击杀 / 死亡 / 助攻", [g.kills, g.deaths, g.assists].join(" / ")],
          ["10 分钟经济差", format(g.gold10)],
          ["10 分钟补刀差", format(g.cs10)],
          ["对英雄伤害", g.dmg.toLocaleString()],
          ["参团率", g.kp + "%"],
          ["视野得分", g.vision],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <h3>
        <Shield size={17} /> 符文配置
      </h3>
      <p>
        <Rune name={g.rune} />
      </p>
      <p>{g.runes.join(" · ")}</p>
      <h3>
        <Trophy size={17} /> 购买时间线
      </h3>
      <div className="purchases">
        {g.purchases.map((p) => (
          <div key={p.item}>
            <small>{p.minute} 分钟</small>
            {items[p.item]}
          </div>
        ))}
      </div>
      <button className="primary wide" onClick={() => study(g)}>
        查看这个对位的历史记录
      </button>
    </Modal>
  );
}

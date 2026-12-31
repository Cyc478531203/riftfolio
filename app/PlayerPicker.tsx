import { useEffect, useRef, useState } from "react";
import { ChevronRight, Monitor, Search, UserRound, X } from "lucide-react";
import {
  players,
  isLocalPlayer,
  type Player,
  type LocalPlayer,
} from "@/domain/games";
import {
  matchesIdentity,
  splitIdentity,
  type ClientView,
} from "@/domain/identity";
import { searchHeroes } from "@/domain/champions";
import {
  parseQuery,
  regions,
  sameID,
  type Lookup,
  type Query,
  type Region,
} from "@/domain/lookup";
import type { useLocalClient } from "./useLocalClient";
import { Modal, Portrait } from "./ui";

export function PlayerPortrait({
  player,
  size = 44,
}: {
  player: Player;
  size?: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!isLocalPlayer(player)) return <Portrait id={player.icon} size={size} />;
  return (
    <span
      className="portrait playerIcon"
      style={{ width: size, height: size }}
      title={player.name}
    >
      {player.avatar && broken !== player.avatar ? (
        <img
          src={player.avatar}
          alt={player.name + "的头像"}
          onError={() => setBroken(player.avatar)}
        />
      ) : (
        <UserRound size={Math.round(size * 0.55)} aria-label="暂无玩家头像" />
      )}
    </span>
  );
}

function Identity({ player }: { player: Player }) {
  return (
    <>
      <PlayerPortrait player={player} size={38} />
      <span className="identityLabel">
        {player.name}
        {player.tag && <small>#{player.tag}</small>}
      </span>
    </>
  );
}

export function Finder({
  select,
  study,
  close,
  local,
  lookup,
  show,
  pair,
}: {
  select: (player: Player) => void;
  study: (id: string) => void;
  close: () => void;
  local: LocalPlayer | null;
  lookup: ReturnType<typeof useLocalClient>["lookup"];
  show: (query: Query, data: Lookup) => void;
  pair?: () => void;
}) {
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const nameField = useRef<HTMLInputElement>(null);
  const tagField = useRef<HTMLInputElement>(null);
  const [sources, setSources] = useState<{ cn: boolean; riot: boolean }>();
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/players", {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      signal: request.signal,
    })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          !request.signal.aborted &&
          typeof data === "object" &&
          data !== null &&
          "cn" in data &&
          "riot" in data &&
          typeof data.cn === "boolean" &&
          typeof data.riot === "boolean"
        )
          setSources({ cn: data.cn, riot: data.riot });
      })
      .catch(() => {});
    return () => request.abort();
  }, []);
  const [region, setRegion] = useState<Region>(local ? "local" : "cn");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function reset() {
    pending.current?.abort();
    setBusy(false);
    setError("");
  }
  const unavailable =
    region !== "local" && sources && !sources[region === "cn" ? "cn" : "riot"];
  const invalid = !!tag && !/^[0-9a-zA-Z]{1,5}$/.test(tag);
  async function search() {
    if (busy || unavailable) return;
    const query = parseQuery({ name, tag, region });
    if (!query) {
      setError("请填写玩家名和 # 后的编号。");
      return;
    }
    if (query.region === "local" && local && sameID(local, query))
      return select(local);
    const controller = new AbortController();
    pending.current = controller;
    setError("");
    setBusy(true);
    try {
      const data = await lookup(query, controller.signal);
      if (!controller.signal.aborted) show(query, data);
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error && err.name === "Error"
            ? err.message
            : "连接失败，请检查网络后重试。",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const found =
    local && region === "local" && matchesIdentity(local, name, tag)
      ? [local]
      : [];
  const heroes = tag ? [] : searchHeroes(name).slice(0, 6);
  function changeName(value: string) {
    const identity = splitIdentity(value);
    setName(identity.name);
    if (identity.number !== null) {
      setTag(identity.number);
      tagField.current?.focus();
    }
  }
  return (
    <Modal title="查找玩家或英雄" close={close}>
      <form
        onChange={reset}
        className="searchField identitySearch"
        onSubmit={(e) => {
          e.preventDefault();
          if (!tag && heroes.length) study(heroes[0].id);
          else void search();
        }}
        noValidate
      >
        <button
          type="submit"
          className="searchSubmit"
          aria-label="打开匹配结果"
        >
          <Search size={17} />
        </button>
        <input
          ref={nameField}
          aria-label="玩家名或英雄名"
          placeholder="玩家名或英雄名、拼音"
          autoFocus
          autoComplete="off"
          value={name}
          onChange={(e) => changeName(e.target.value)}
        />
        <span className="hash" aria-hidden="true">
          #
        </span>
        <input
          ref={tagField}
          className="tagField"
          aria-label="玩家编号"
          placeholder="编号"
          autoComplete="off"
          value={tag}
          aria-invalid={invalid}
          onChange={(e) => {
            const value = e.target.value.trim().normalize("NFKC");
            if (value.includes("#") && !value.startsWith("#"))
              changeName(value);
            else setTag(value.replace(/^#/, ""));
          }}
          onKeyDown={(e) => {
            if (!tag && e.key === "Backspace") {
              e.preventDefault();
              nameField.current?.focus();
            }
          }}
        />
        {(name || tag) && (
          <button
            type="button"
            className="icon"
            aria-label="清空搜索"
            onClick={() => {
              reset();
              setName("");
              setTag("");
              nameField.current?.focus();
            }}
          >
            <X size={15} />
          </button>
        )}
      </form>
      <div className="lookupActions queryOptions">
        <label>
          大区
          <select
            aria-label="战绩大区"
            value={region}
            onChange={(e) => {
              reset();
              setRegion(e.target.value as Region);
            }}
          >
            {Object.entries(regions)
              .filter(([key]) => key !== "local" || local)
              .map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
          </select>
        </label>
        <button
          className="primary"
          type="button"
          disabled={busy || invalid || unavailable || !name.trim() || !tag}
          onClick={() => void search()}
        >
          {busy ? "查询中…" : "查询战绩"}
        </button>
      </div>
      {unavailable ? (
        <div role="status" className="lookupError">
          <p className="queryHint">
            {region === "cn"
              ? "当前网站尚未接入国服在线战绩。登录游戏并连接本机助手，可查询同区玩家。"
              : "当前网站尚未配置此大区的 Riot 数据服务。"}
          </p>
          {local ? (
            <button
              className="secondary"
              onClick={() => {
                reset();
                setRegion("local");
              }}
            >
              切换到本机所在区
            </button>
          ) : (
            pair && (
              <button className="secondary" onClick={pair}>
                连接本机助手
              </button>
            )
          )}
        </div>
      ) : invalid || error ? (
        <div role="alert" className="lookupError">
          <p className="tagError">
            {invalid ? "编号最多 5 位，可使用数字和英文字母。" : error}
          </p>
          {pair && !invalid && region === "cn" && (
            <button className="secondary" onClick={pair}>
              连接本机助手
            </button>
          )}
        </div>
      ) : (
        <p role="status" className="queryHint">
          {busy
            ? "正在查询公开对局…"
            : region === "local"
              ? "粘贴完整 ID（如 青雾#01234），在当前客户端大区查询公开战绩。"
              : "可粘贴「青雾#01234」。查询时会将 ID 发送至所选大区的数据服务。"}
        </p>
      )}
      {found.length > 0 && <h3>玩家</h3>}
      {found.map((p) => (
        <button
          key={p.id}
          className="found playerOption"
          onClick={() => select(p)}
        >
          <Identity player={p} />
          <small>本机登录</small>
          <ChevronRight size={16} />
        </button>
      ))}
      {local && !name && !tag && (
        <details className="demoChoices">
          <summary>浏览演示账号（虚构数据）</summary>
          {players.map((p) => (
            <button
              className="found playerOption"
              key={p.id}
              onClick={() => select(p)}
            >
              <Identity player={p} />
              <small>演示 · {p.rank}</small>
              <ChevronRight size={16} />
            </button>
          ))}
        </details>
      )}
      {heroes.length > 0 && <h3>英雄</h3>}
      {heroes.map((h) => (
        <button className="found" key={h.id} onClick={() => study(h.id)}>
          <Portrait id={h.id} />
          {h.name}
          <small>
            {h.title} · {h.lanes.join(" / ")}
          </small>
          <ChevronRight size={16} />
        </button>
      ))}
      {!found.length && !heroes.length && !invalid && !tag && !error && (
        <p className="empty">未找到匹配英雄。填写编号可查询玩家。</p>
      )}
    </Modal>
  );
}

export const messages = {
  checking: "正在检测客户端",
  browser: "当前网页未连接本机助手",
  offline: "未检测到英雄联盟客户端",
  waiting: "尚未登录英雄联盟客户端",
  unavailable: "暂时无法读取本机账号",
  permissions: "客户端正在运行，权限不匹配",
  noSession: "客户端正在运行，连接尚未就绪",
  multiple: "检测到多个客户端",
  certificate: "无法验证客户端证书",
  connected: "本机客户端已连接",
};

function PairForm({
  connect,
  close,
}: {
  connect: ReturnType<typeof useLocalClient>["pairing"]["connect"];
  close: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  return (
    <form
      className="pairForm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const request = new AbortController();
        pending.current = request;
        setBusy(true);
        setError("");
        const reason = await connect(
          code.replace(/[-\s]/g, "").toLowerCase(),
          request.signal,
        );
        if (request.signal.aborted) return;
        setBusy(false);
        if (reason) setError(reason);
        else close();
      }}
    >
      <p>
        在这台电脑的折跃项目目录运行{" "}
        <code>
          {location.origin.includes("127.0.0.1")
            ? "npm run companion:preview"
            : "npm run companion"}
        </code>
        ，输入窗口里的连接码。浏览器询问时允许访问本地网络。
      </p>
      <div className="lookupActions">
        <input
          aria-label="助手连接码"
          placeholder="输入本次连接码"
          autoComplete="off"
          spellCheck={false}
          value={code}
          maxLength={32}
          onChange={(e) => setCode(e.target.value)}
          disabled={busy}
        />
        <button className="primary" disabled={busy || !code.trim()}>
          {busy ? "连接中…" : "连接助手"}
        </button>
      </div>
      <p className="queryHint">
        无需游戏密码。连接仅在当前页面生效，本机战绩不会上传。
      </p>
      {error && (
        <p className="tagError" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function AccountPicker({
  client,
  pairing,
  select,
  close,
}: {
  client: ClientView;
  pairing: ReturnType<typeof useLocalClient>["pairing"];
  select: (p: Player) => void;
  close: () => void;
}) {
  return (
    <Modal title="客户端状态" close={close}>
      <h3>
        <Monitor size={17} />
        {messages[client.state]}
      </h3>
      {pairing.paired && (
        <p className="queryHint">
          {pairing.live
            ? "实时监听登录、退出与对局变化"
            : "已连接折跃助手，正在定时检查客户端"}
        </p>
      )}
      {client.state === "connected" ? (
        <button
          className="found playerOption"
          onClick={() => select(client.player)}
        >
          <Identity player={client.player} />
          <small>我的战绩</small>
          <ChevronRight size={16} />
        </button>
      ) : pairing.canPair ? (
        <PairForm connect={pairing.connect} close={close} />
      ) : (
        <p className="clientState">
          {client.state === "permissions"
            ? "游戏权限较高。请优先以普通权限重新打开游戏和折跃，或单独使用经过信任的本机助手。"
            : client.state === "noSession"
              ? "请等待客户端加载完成。若持续无法连接，请运行 npm run league:check 查看状态。"
              : client.state === "browser"
                ? "当前网址不支持本机助手，可使用 ID 查询公开战绩。"
                : "请在本机登录游戏，页面会自动检测账号。"}
        </p>
      )}
      {pairing.paired && (
        <button
          className="secondary"
          onClick={() => {
            pairing.disconnect();
            close();
          }}
        >
          断开助手并清除本机战绩
        </button>
      )}
    </Modal>
  );
}

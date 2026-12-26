import { useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  Monitor,
  Search,
  UserRound,
  X,
} from "lucide-react";
import {
  players,
  isLocalPlayer,
  type Player,
  type LocalPlayer,
} from "@/domain/games";
import {
  matchesIdentity,
  splitIdentity,
  type ClientStatus,
} from "@/domain/identity";
import { searchHeroes } from "@/domain/champions";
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
}: {
  select: (player: Player) => void;
  study: (id: string) => void;
  close: () => void;
  local: LocalPlayer | null;
}) {
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const nameField = useRef<HTMLInputElement>(null);
  const tagField = useRef<HTMLInputElement>(null);
  const invalid = !!tag && !/^[0-9]+$/.test(tag);
  const found: Player[] = (local ? [local, ...players] : [...players]).filter(
    (p) => matchesIdentity(p, name, tag),
  );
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
        className="searchField identitySearch"
        onSubmit={(e) => {
          e.preventDefault();
          if (invalid) return;
          if (found.length === 1) select(found[0]);
          else if (!found.length && heroes.length) study(heroes[0].id);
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
          aria-label="数字编号"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="数字编号"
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
              setName("");
              setTag("");
              nameField.current?.focus();
            }}
          >
            <X size={15} />
          </button>
        )}
      </form>
      {invalid && (
        <p className="tagError" role="alert">
          编号只支持数字。含字母的账号可以只搜玩家名。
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
          <small>{isLocalPlayer(p) ? "本机登录" : p.rank}</small>
          <ChevronRight size={16} />
        </button>
      ))}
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
      {!found.length && !heroes.length && !invalid && (
        <p className="empty">
          未找到匹配结果。当前可搜索演示玩家{local ? "和本机账号" : ""}。
        </p>
      )}
    </Modal>
  );
}

const messages = {
  offline: "等待本机英雄联盟客户端启动",
  waiting: "等待客户端完成登录",
  unavailable: "暂时无法读取本机资料，将自动重试",
  multiple: "检测到多个客户端，请指定游戏目录",
  certificate: "无法验证客户端证书，请检查本机连接",
  connected: "正在读取本机登录资料",
};

export function AccountPicker({
  client,
  account,
  select,
  close,
}: {
  client: ClientStatus | null;
  account: Player;
  select: (p: Player) => void;
  close: () => void;
}) {
  return (
    <Modal title="切换账号" close={close}>
      {client && (
        <>
          <h3>
            <Monitor size={17} />
            本机客户端
          </h3>
          {client.state === "connected" ? (
            <button
              className="found playerOption"
              onClick={() => select(client.player)}
            >
              <Identity player={client.player} />
              <small>跟随登录</small>
              {account.id === client.player.id ? (
                <Check size={18} />
              ) : (
                <ChevronRight size={16} />
              )}
            </button>
          ) : (
            <p className="clientState" role="status">
              {messages[client.state]}
            </p>
          )}
        </>
      )}
      <h3>演示账号</h3>
      {players.map((p) => (
        <button
          key={p.id}
          className="found playerOption"
          onClick={() => select(p)}
        >
          <Identity player={p} />
          <small>主玩{p.main}</small>
          {p.id === account.id ? <Check size={18} /> : <UserRound size={18} />}
        </button>
      ))}
    </Modal>
  );
}

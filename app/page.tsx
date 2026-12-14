"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Search,
  X,
  UserRound,
} from "lucide-react";
import {
  byLane,
  demoGames,
  players,
  type Game,
  type Player,
} from "@/domain/games";
import { hero, searchHeroes, type Role } from "@/domain/champions";
import { snapshots, type Patch } from "@/domain/patches";
import { type Section, WorkspaceContext } from "./context";
import { Lanes, Modal, Portrait, Select, MatchDetail } from "./ui";
import { Overview } from "./Overview";
import { Archive, Research } from "./Research";
import { Draft } from "./Draft";
import { News } from "./News";

const sections: Section[] = [
  "个人概览",
  "英雄研究",
  "对局档案",
  "BP 沙盘",
  "版本动态",
];
function deviceHeaders() {
  const id = localStorage.getItem("rift-device") || crypto.randomUUID();
  localStorage.setItem("rift-device", id);
  return { "x-rift-device": id };
}
function Finder({
  select,
  study,
  close,
}: {
  select: (p: Player) => void;
  study: (id: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const found = players.filter((p) =>
    (p.name + "#" + p.tag).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const heroes = searchHeroes(query).slice(0, 6);
  return (
    <Modal title="查找玩家或英雄" close={close}>
      <div className="searchField">
        <Search size={18} />
        <input
          autoFocus
          placeholder="输入玩家名或英雄名称、拼音"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {found.length > 0 && <h3>演示玩家</h3>}
      {found.map((p) => (
        <button key={p.id} className="found" onClick={() => select(p)}>
          <Portrait id={p.icon} />
          {p.name}{" "}
          <small>
            #{p.tag} · {p.rank}
          </small>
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
      {!found.length && !heroes.length && (
        <p className="empty">没有匹配结果。当前仅收录演示玩家。</p>
      )}
    </Modal>
  );
}
export default function Page() {
  const [section, setSection] = useState<Section>("个人概览");
  const [player, setPlayer] = useState<Player>(players[0]);
  const [account, setAccount] = useState<Player>(players[0]);
  const [role, setRole] = useState<Role>("中单");
  const [count, setCount] = useState(20);
  const [games, setGames] = useState<Game[]>(() => demoGames(players[0]));
  const [selected, setSelected] = useState<Game | null>(null);
  const [activeHero, setActiveHero] = useState<string>("");
  const [opponent, setOpponent] = useState("");
  const [popup, setPopup] = useState<"search" | "account" | null>(null);
  const [status, setStatus] = useState("同步中");
  const [pending, setPending] = useState(true);
  const [records, setRecords] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(false);
  const [patches, setPatches] = useState<Patch[]>(snapshots);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(0);
  const requestId = useRef(0);
  const { current, previous } = useMemo(
    () => byLane(games, role, count),
    [games, role, count],
  );
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function notify(message: string) {
    clearTimeout(timer.current);
    setToast(message);
    timer.current = setTimeout(() => setToast(""), 3400);
  }
  function navigate(page: Section) {
    setSection(page);
    setPopup(null);
    setSelected(null);
    setActiveHero("");
    setOpponent("");
    window.scrollTo({ top: 0 });
  }
  function study(id: string, enemy = "") {
    navigate("英雄研究");
    if (!hero[id].lanes.includes(role)) setRole(hero[id].lanes[0]);
    setActiveHero(id);
    setOpponent(enemy);
  }
  async function sync(p: Player, manual = false) {
    const id = ++requestId.current;
    setPending(true);
    try {
      const response = await fetch("/api/profile?id=" + p.id, {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const data = (await response.json()) as { games: Game[]; added: number };
      if (requestId.current !== id) return;
      setGames(data.games);
      setStatus("已同步 " + data.games.length + " 场");
      if (manual)
        notify(
          data.added ? "已新增 " + data.added + " 场" : "演示战绩已是最新",
        );
    } catch {
      if (requestId.current !== id) return;
      setGames(demoGames(p));
      setStatus("离线演示");
      if (manual) notify("数据库暂时无法连接，已显示本地样本");
    } finally {
      if (requestId.current === id) setPending(false);
    }
  }
  function switchPlayer(p: Player, login = false) {
    if (login) {
      setAccount(p);
      localStorage.setItem("rift-account", p.id);
    }
    setPlayer(p);
    setRole(p.main);
    setGames(demoGames(p));
    navigate("个人概览");
    void sync(p);
  }
  async function refresh() {
    setChecking(true);
    try {
      const res = await fetch("/api/patches", { cache: "no-store" });
      if (!res.ok) throw Error();
      const result = (await res.json()) as {
        patches: Patch[];
        checked: number;
        offline: boolean;
      };
      setPatches(result.patches);
      setChecked(result.checked);
      setOnline(!result.offline && !!result.checked);
    } catch {
      setOnline(false);
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    const active =
      players.find((p) => p.id === localStorage.getItem("rift-account")) ||
      players[0];
    setAccount(active);
    setPlayer(active);
    setRole(active.main);
    setGames(demoGames(active));
    void sync(active);
    fetch("/api/records", { headers: deviceHeaders() })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json() as Promise<Record<string, string>>;
      })
      .then((data) => setRecords((old) => ({ ...data, ...old })))
      .catch(() => notify("暂时无法读取云端笔记"));
    void refresh();
    const poll = setInterval(refresh, 900000);
    const keyboard = (event: KeyboardEvent) => {
      if (
        event.key === "/" &&
        !document.querySelector("dialog[open]") &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(
          (event.target as HTMLElement)?.tagName,
        )
      ) {
        event.preventDefault();
        setPopup("search");
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => {
      clearInterval(poll);
      clearTimeout(timer.current);
      window.removeEventListener("keydown", keyboard);
    };
  }, []);
  async function save(key: string, value: string) {
    try {
      const response = await fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...deviceHeaders() },
        body: JSON.stringify({ key: account.id + ":" + key, value }),
      });
      if (!response.ok) throw Error();
      setRecords((old) => ({ ...old, [account.id + ":" + key]: value }));
      notify("已保存");
      return true;
    } catch {
      notify("保存失败，请检查连接后重试");
      return false;
    }
  }
  const personal = Object.fromEntries(
    Object.entries(records)
      .filter(([key]) => key.startsWith(account.id + ":"))
      .map(([key, value]) => [key.slice(account.id.length + 1), value]),
  );
  const overview = section === "个人概览";
  const isSelf = player.id === account.id;
  return (
    <WorkspaceContext.Provider
      value={{
        player,
        role,
        count,
        current,
        previous,
        games,
        records: personal,
        save,
        navigate,
        study,
        detail: setSelected,
        patches,
      }}
    >
      <div className="topbar">
        <div className="wrap nav">
          <button className="brand" onClick={() => navigate("个人概览")}>
            <span className="mark" />
            Riftfolio
          </button>
          <nav>
            {sections.map((name) => (
              <button
                key={name}
                aria-current={section === name ? "page" : undefined}
                onClick={() => navigate(name)}
              >
                {name}
                {name === "版本动态" && <i />}
              </button>
            ))}
          </nav>
          <button
            className="search"
            onClick={() => setPopup("search")}
            aria-label="搜索玩家或英雄"
          >
            <Search size={17} />
            <span>搜索玩家、英雄</span>
            <kbd>/</kbd>
          </button>
          <button
            className="account"
            onClick={() => setPopup("account")}
            aria-label="切换演示账号"
          >
            <Portrait id={account.icon} size={34} />
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
      <main className="wrap">
        {overview ? (
          <section className="banner">
            <div className="identity">
              <div className="avatar">
                <Portrait id={player.icon} size={90} />
                <b>{player.level}</b>
              </div>
              <div>
                <div className="accountName">
                  <h1>{player.name}</h1>
                  <span>#{player.tag}</span>
                </div>
                <div className="rank">
                  <span className="gem" />
                  {player.rank}
                  <i /> {player.lp} 胜点
                </div>
                <div className="server">
                  艾欧尼亚 <i /> {isSelf ? "演示账号" : "演示玩家"}
                </div>
              </div>
            </div>
            <div className="sync">
              <button
                onClick={() =>
                  isSelf ? sync(player, true) : switchPlayer(account)
                }
                disabled={pending}
              >
                <RefreshCw size={15} className={pending ? "spin" : ""} />
                {isSelf ? "更新战绩" : "返回我的档案"}
              </button>
              <span>{pending ? "正在同步" : status}</span>
            </div>
          </section>
        ) : (
          <div className="sectionHeading">
            <h1>{section}</h1>
            <button className="plain" onClick={() => setPopup("search")}>
              <Portrait id={player.icon} size={26} />
              {player.name} · 演示
              <ChevronDown size={15} />
            </button>
          </div>
        )}
        {section !== "BP 沙盘" && section !== "版本动态" && (
          <div className="filters">
            <Lanes
              role={role}
              setRole={(r) => {
                setRole(r);
                setActiveHero("");
                setOpponent("");
              }}
            />
            <div className="ranges">
              {overview && <span className="filterHint">仅统计{role}对局</span>}
              <Select
                label="统计场次"
                options={["近 10 场", "近 20 场", "近 30 场"]}
                value={"近 " + count + " 场"}
                change={(v) => setCount(Number(v.split(" ")[1]))}
              />
            </div>
          </div>
        )}
        {overview && <Overview />}
        {section === "对局档案" && <Archive key={player.id + role + count} />}
        {section === "英雄研究" && (
          <Research
            key={player.id + role + activeHero + opponent}
            initial={activeHero}
            opponent={opponent}
          />
        )}
        <div hidden={section !== "BP 沙盘"}>
          {section === "BP 沙盘" && <Draft key={account.id} />}
        </div>
        {section === "版本动态" && (
          <News
            online={online}
            checked={checked}
            checking={checking}
            refresh={refresh}
          />
        )}
        <footer>
          Riftfolio · 折跃 <span>v0.1.0</span>
          <span>玩家与对局为演示数据，分析仅供研究。</span>
          <a
            href="https://github.com/Cyc478531203/riftfolio"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </footer>
      </main>
      {popup === "search" && (
        <Finder
          select={switchPlayer}
          study={study}
          close={() => setPopup(null)}
        />
      )}
      {popup === "account" && (
        <Modal title="演示登录" close={() => setPopup(null)}>
          <p>
            选择一个演示身份，系统会自动同步该身份的战绩和组排信息。所有账号均为虚构样本。
          </p>
          {players.map((p) => (
            <button
              key={p.id}
              className="found"
              onClick={() => switchPlayer(p, true)}
            >
              <Portrait id={p.icon} />
              {p.name}
              <small>
                #{p.tag} · 主玩{p.main}
              </small>
              {p.id === account.id ? (
                <Check size={18} />
              ) : (
                <UserRound size={18} />
              )}
            </button>
          ))}
        </Modal>
      )}
      {selected && (
        <MatchDetail
          game={selected}
          close={() => setSelected(null)}
          study={(g) => study(g.champ, g.enemy)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button className="icon" onClick={() => setToast("")}>
            <X size={14} />
          </button>
        </div>
      )}
    </WorkspaceContext.Provider>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Monitor, ChevronDown, UserRound, Search, X } from "lucide-react";
import {
  byLane,
  demoGames,
  type Game,
  type DemoPlayer,
  isLocalPlayer,
  type Player,
} from "@/domain/games";
import { hero, type Role } from "@/domain/champions";
import { snapshots, type Patch } from "@/domain/patches";
import type { HistoryLimit } from "@/domain/history";
import { type Section, WorkspaceContext } from "./context";
import { Lanes, Select, MatchDetail } from "./ui";
import { Finder, AccountPicker, PlayerPortrait } from "./PlayerPicker";
import { useLocalClient } from "./useLocalClient";
import { desktop, desktopRequest } from "./desktopBridge";
import { regions, sameID, type Query, type Lookup } from "@/domain/lookup";
import { ClientMatches, LockedMatches, MatchList } from "./ClientMatches";
import { readRecords, writeRecord } from "./records";
import { RankCrest } from "./RankCrest";
import { Overview } from "./Overview";
import { Archive, Research } from "./Research";
import { Notebook } from "./Notebook";
import { Draft } from "./Draft";
import { usePatchRead } from "./usePatchRead";
import { News } from "./News";

const sections: Section[] = [
  "个人概览",
  "英雄研究",
  "对局档案",
  "个人数据库",
  "BP 沙盘",
  "版本动态",
];
const guest = { id: "guest", name: "访客" };
const emptyGames: Game[] = [];

export default function Page() {
  const connection = useLocalClient();
  const { client } = connection;
  const [section, setSection] = useState<Section>("个人概览");
  return (
    <Session
      key={client.state === "connected" ? client.epoch : guest.id}
      connection={connection}
      section={section}
      setSection={setSection}
    />
  );
}

function Session({
  connection: {
    client,
    busy,
    retry,
    session,
    refreshHistory,
    pairing,
    lookup,
    loadDetail,
    setHistoryLimit,
  },
  section,
  setSection,
}: {
  connection: ReturnType<typeof useLocalClient>;
  section: Section;
  setSection: (page: Section) => void;
}) {
  const account = client.state === "connected" ? client.player : null;
  const [viewed, setViewed] = useState<DemoPlayer | null>(null);
  const demo = account ? viewed : null;
  const history = section === "个人概览" || section === "对局档案";
  const retained = !account && history ? session.snapshot : null;
  const [search, setSearch] = useState<{
    query: Query;
    data: Lookup;
    limit?: HistoryLimit;
  } | null>(null);
  const searched = history ? search : null;
  const [updating, setUpdating] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const player = searched?.data.player ?? demo ?? account ?? retained?.player;
  const pair = pairing.canPair
    ? (pairing.acceptTicket ?? (() => setPopup("account")))
    : undefined;
  const owner = account?.id ?? guest.id;
  const [role, setRole] = useState<Role>("中单");
  const [count, setCount] = useState(20);
  // Example data is only shown on explicit selection from a logged-in search.
  const games = useMemo(() => (demo ? demoGames(demo) : emptyGames), [demo]);
  const [selected, setSelected] = useState<Game | null>(null);
  const [activeHero, setActiveHero] = useState<string>("");
  const [opponent, setOpponent] = useState("");
  const [popup, setPopup] = useState<"search" | "account" | null>(null);
  const [records, setRecords] = useState<Record<string, string>>({});
  const [notebookVisited, setNotebookVisited] = useState(
    section === "个人数据库",
  );
  const [recordsReady, setRecordsReady] = useState(false);
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(false);
  const [patches, setPatches] = useState<Patch[]>(snapshots);
  const [checking, setChecking] = useState(true);
  const [checked, setChecked] = useState(0);
  const dots = usePatchRead(
    owner,
    recordsReady && checked > 0,
    patches,
    records,
    section === "版本动态",
  );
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
    if (page === "个人数据库") setNotebookVisited(true);
    dots.setFavoritesVersion("");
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
  function showResult(next: typeof search) {
    pending.current?.abort();
    setUpdating(false);
    setViewed(null);
    setSearch(next);
    navigate("个人概览");
  }
  async function visit(query: Query, signal: AbortSignal) {
    if (query.region === "local" && account && sameID(query, account)) {
      setViewed(null);
      showResult(null);
      return;
    }
    const data = await lookup(query, signal);
    if (!signal.aborted) showResult({ query, data });
  }
  async function refreshResult(limit: HistoryLimit = searched?.limit ?? 20) {
    if (!searched || updating) return;
    const controller = new AbortController();
    pending.current = controller;
    setUpdating(true);
    try {
      const data = await lookup(searched.query, controller.signal, limit);
      if (!controller.signal.aborted)
        setSearch({ query: searched.query, data, limit });
    } catch (err) {
      if (!controller.signal.aborted) {
        // A failed refresh may indicate a newly private profile. Do not
        // continue displaying the previous third-party snapshot.
        setSearch(null);
        notify(
          err instanceof Error && err.name === "Error"
            ? err.message
            : "更新失败，请稍后重试。",
        );
      }
    } finally {
      if (!controller.signal.aborted) setUpdating(false);
    }
  }
  function switchPlayer(p: Player) {
    if (!account) return;
    showResult(null);
    setViewed(isLocalPlayer(p) ? null : p);
    setRole(isLocalPlayer(p) ? "中单" : p.main);
  }
  async function refresh() {
    setChecking(true);
    try {
      const res = desktop
        ? await desktopRequest("/api/patches", AbortSignal.timeout(10000))
        : await fetch("/api/patches", { cache: "no-store" });
      if (!res.ok) throw Error();
      const result = (await res.json()) as {
        patches: Patch[];
        checked: number;
        offline: boolean;
      };
      if (!result.patches?.length) throw Error();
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
    void readRecords(owner)
      .then((data) => {
        setRecords((old) => ({ ...data, ...old }));
        setRecordsReady(true);
      })
      .catch(() => notify("暂时无法读取已保存的内容"));
    // Cancel the initial request if this identity unmounts before polling starts.
    const initial = setTimeout(refresh, 0);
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
      clearTimeout(initial);
      clearInterval(poll);
      clearTimeout(timer.current);
      window.removeEventListener("keydown", keyboard);
    };
  }, [owner]);
  async function save(key: string, value: string) {
    try {
      await writeRecord(owner, key, value);
      setRecords((old) => ({ ...old, [key]: value }));
      notify(owner === "guest" ? "已保存在此浏览器" : "已保存");
      return true;
    } catch {
      notify("保存失败，请检查连接后重试");
      return false;
    }
  }
  const overview = section === "个人概览";
  const localProfile = player && isLocalPlayer(player);
  return (
    <WorkspaceContext.Provider
      value={{
        player: demo ?? account ?? guest,
        role,
        count,
        current,
        previous,
        games,
        records,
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
                {name === "版本动态" && dots.unread && (
                  <i role="img" aria-label="有版本更新" />
                )}
              </button>
            ))}
          </nav>
          <button
            className="search"
            onClick={() => setPopup("search")}
            aria-label={desktop && !account ? "搜索英雄" : "搜索玩家或英雄"}
          >
            <Search size={17} />
            <span>{desktop && !account ? "搜索英雄" : "搜索玩家、英雄"}</span>
            <kbd>/</kbd>
          </button>
          <button
            className="account"
            onClick={() => setPopup("account")}
            aria-label="客户端状态"
          >
            {account ? (
              <PlayerPortrait player={account} size={34} />
            ) : (
              <UserRound size={21} />
            )}
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
      <main className="wrap">
        {overview && player ? (
          <section className="banner profileBanner">
            <div className="identity">
              <div className="avatar">
                <PlayerPortrait player={player} size={90} />
                {player.level !== null && <b>{player.level}</b>}
              </div>
              <div>
                <div className="accountName">
                  <h1>{player.name}</h1>
                  {player.tag && <span>#{player.tag}</span>}
                </div>
                {localProfile ? (
                  <>
                    <div className="rank">
                      <Monitor size={16} />
                      {searched
                        ? regions[searched.query.region] + " · 公开战绩"
                        : "本机客户端"}
                    </div>
                    <div className="server">
                      {searched ? (
                        <button
                          className="backHistory"
                          onClick={() => showResult(null)}
                        >
                          {account || retained ? "返回我的战绩" : "退出查询"}
                        </button>
                      ) : retained ? (
                        <span className="connectionHint">
                          上次登录 · 仅供回看
                        </span>
                      ) : (
                        <>
                          <span className="liveDot" />
                          {pairing.live
                            ? "已连接 · 实时监听"
                            : "已连接 · 定时检测"}
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rank">
                      <span className="gem" />
                      {player.rank}
                      <i /> {player.lp} 胜点
                    </div>
                    <div className="server">演示玩家 · 虚构战绩</div>
                  </>
                )}
              </div>
            </div>

            {demo && account && (
              <div className="sync">
                <button onClick={() => switchPlayer(account)}>
                  返回我的战绩
                </button>
              </div>
            )}
            {(!searched || searched.data.player.ranks) && (
              <RankCrest player={player} />
            )}
          </section>
        ) : (
          section !== "BP 沙盘" && (
            <div className="sectionHeading">
              <h1>{section}</h1>
              {player && section !== "个人数据库" && (
                <button className="plain" onClick={() => setPopup("search")}>
                  <PlayerPortrait player={player} size={26} />
                  {player.name} ·{" "}
                  {searched
                    ? "公开战绩"
                    : retained
                      ? "上次登录"
                      : localProfile
                        ? "本机"
                        : "演示"}
                  <ChevronDown size={15} />
                </button>
              )}
            </div>
          )
        )}
        {(section === "英雄研究" || (history && demo)) && (
          <div className="filters">
            <Lanes
              role={role}
              setRole={(r) => {
                setRole(r);
                setActiveHero("");
                setOpponent("");
              }}
            />
            {demo && (
              <div className="ranges">
                {overview && (
                  <span className="filterHint">仅统计{role}对局</span>
                )}
                <Select
                  label="统计场次"
                  options={["近 10 场", "近 20 场", "近 30 场"]}
                  value={"近 " + count + " 场"}
                  change={(v) => setCount(Number(v.split(" ")[1]))}
                />
              </div>
            )}
          </div>
        )}
        {searched && (
          <MatchList
            search={() => setPopup("search")}
            key={searched.data.player.id + searched.query.region}
            query={searched.query}
            loadDetail={loadDetail}
            visit={visit}
            limit={searched.limit ?? 20}
            changeLimit={(limit) => {
              if (searched.data.games.length >= limit)
                setSearch({ ...searched, limit });
              else void refreshResult(limit);
            }}
            result={searched.data.games}
            source={searched.data.source}
            loading={updating}
            refresh={refreshResult}
          >
            {searched.data.partial && (
              <p role="status">部分对局未能读取，统计只包含已加载的对局。</p>
            )}
          </MatchList>
        )}
        {history && !searched && !retained && client.state !== "connected" && (
          <LockedMatches
            form={
              !desktop && (
                <Finder
                  inline
                  local={null}
                  lookup={lookup}
                  show={(query, data) => showResult({ query, data })}
                  select={switchPlayer}
                  study={study}
                  close={() => setPopup(null)}
                />
              )
            }
            pair={pair}
            pairingBusy={pairing.pairingBusy}
            launchError={pairing.launchError}
            client={client}
            busy={busy}
            retry={retry}
          />
        )}
        {history && !searched && (account || retained) && !demo && (
          <ClientMatches
            search={() => setPopup("search")}
            session={session}
            refresh={refreshHistory}
            loadDetail={loadDetail}
            visit={visit}
            changeLimit={setHistoryLimit}
          />
        )}
        {overview && demo && <Overview />}
        {section === "对局档案" && demo && (
          <Archive key={demo.id + role + count} />
        )}
        {section === "英雄研究" && (
          <Research
            key={(player?.id ?? owner) + role + activeHero + opponent}
            initial={activeHero}
            opponent={opponent}
          />
        )}
        {notebookVisited && (
          <div hidden={section !== "个人数据库"}>
            {account ? (
              <Notebook
                owner={account.id}
                name={account.name}
                games={session.snapshot?.games ?? []}
              />
            ) : (
              <section className="panel notebookIntro">
                <h2>你的符文、出装与对线笔记</h2>
                <p>
                  {desktop
                    ? "登录英雄联盟后，折跃会自动打开对应账号的个人数据库。"
                    : "连接本机已登录的英雄联盟客户端后，才能查看和编辑该账号的笔记。搜索其他玩家不会打开对方的个人数据库。"}
                </p>
                <button className="primary" onClick={() => setPopup("account")}>
                  {pair ? "连接本机助手" : "查看连接状态"}
                </button>
              </section>
            )}
          </div>
        )}
        <div hidden={section !== "BP 沙盘"}>
          {section === "BP 沙盘" && <Draft key={owner} />}
        </div>
        {section === "版本动态" && (
          <News
            favoriteUpdates={dots.favorites}
            readingFavorites={dots.setFavoritesVersion}
            online={online}
            checked={checked}
            checking={checking}
            refresh={refresh}
          />
        )}
        <footer>
          Riftfolio · 折跃 <span>v0.2.0</span>
          <span>
            {searched
              ? "正在查看公开战绩。"
              : demo
                ? "当前展示演示数据。"
                : account || retained
                  ? "本机战绩仅在当前设备显示。"
                  : "英雄研究、BP 沙盘与版本动态可直接使用。"}
          </span>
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
          local={account}
          lookup={lookup}
          pair={pair}
          show={(query, data) => showResult({ query, data })}
          select={switchPlayer}
          study={study}
          close={() => setPopup(null)}
        />
      )}
      {popup === "account" && (
        <AccountPicker
          pairing={pairing}
          client={client}
          select={switchPlayer}
          close={() => setPopup(null)}
        />
      )}
      {demo && selected && (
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

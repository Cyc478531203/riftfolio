import { useEffect, useState } from "react";
import {
  BookOpen,
  Search,
  Monitor,
  RefreshCw,
  Swords,
  Newspaper,
} from "lucide-react";
import { hero } from "@/domain/champions";
import championIds from "@/domain/championIds.json";
import { type ClientView } from "@/domain/identity";
import {
  historyStats,
  historyRange,
  type LocalHistorySource,
  historyLimits,
  matchWindow,
  queueFilters,
  type QueueFilter,
  type RecentMatch,
  type HistoryLimit,
} from "@/domain/history";
import { MatchBoard, type MatchNavigation } from "./Scoreboard";
import type { MatchSession } from "@/domain/matchSession";
import { useWorkspace } from "./context";
import { messages } from "./PlayerPicker";
import { Portrait } from "./ui";
import { BuildStrip, buildLabel } from "./Equipment";
import { desktop, startCompatibleReader } from "./desktopBridge";

const guidance = {
  checking: "正在确认本机登录状态，请稍候。",
  browser:
    "输入玩家名和编号查询已接入大区的公开战绩。连接本机助手后，登录游戏即可自动查看我的战绩。",
  offline: "请在本机打开英雄联盟并登录，页面会自动更新。",
  waiting: "请在游戏客户端完成登录，随后将自动加载战绩。",
  multiple: "请只保留一个客户端，或在本机配置游戏目录。",
  certificate: "请检查本机网络和客户端证书，稍后重试。",
  unavailable: "请确认客户端运行正常，页面会自动重试。",
  permissions:
    "游戏的运行权限高于折跃。请优先以普通权限重新打开游戏和折跃，或单独启动受信任的本机助手。无需重新输入账号。",
  noSession:
    "检测到游戏进程，尚未取得本机连接。请等待客户端加载完成，页面会自动重试。",
};

export function LockedMatches({
  client,
  busy,
  retry,
  form,
  pair,
  pairingBusy,
  launchError,
}: {
  client: Exclude<ClientView, { state: "connected" }>;
  busy: boolean;
  retry: () => void;
  form: React.ReactNode;
  pair?: () => void;
  pairingBusy?: boolean;
  launchError?: boolean;
}) {
  const { navigate } = useWorkspace();
  return (
    <>
      <section className="banner lockedMatches">
        {(desktop || client.state !== "browser") && (
          <span className="lockLabel">
            <Monitor size={15} />
            {messages[client.state]}
          </span>
        )}
        <div role="status">
          <h1>
            {client.state === "checking"
              ? "正在检查登录状态"
              : desktop
                ? "登录游戏后自动显示战绩"
                : "查询召唤师战绩"}
          </h1>
          <p>
            {launchError && client.state === "browser"
              ? "快捷连接已失效或未获得本地网络权限，请使用助手窗口中的连接码。"
              : desktop && client.state === "permissions"
                ? "游戏正在以更高权限运行。可用普通权限重开游戏，或仅为读取助手确认 Windows 权限。"
                : desktop && client.state === "offline"
                  ? "打开英雄联盟并登录，折跃会自动同步当前账号。其他功能可以直接使用。"
                  : client.state === "browser"
                    ? "输入召唤师 ID 查询公开战绩，也可手动连接本机助手。"
                    : guidance[client.state]}
          </p>
        </div>
        {form}
        {(pair ||
          (client.state !== "browser" && client.state !== "checking")) && (
          <div className="lookupActions">
            {desktop && client.state === "permissions" && (
              <button className="primary" onClick={startCompatibleReader}>
                以游戏权限连接
              </button>
            )}
            {pair && (
              <button
                className="secondary"
                onClick={pair}
                disabled={pairingBusy}
              >
                {pairingBusy ? "正在连接…" : "连接本机助手"}
              </button>
            )}
            {client.state !== "browser" && client.state !== "checking" && (
              <button className="secondary" onClick={retry} disabled={busy}>
                <RefreshCw size={15} className={busy ? "spin" : ""} />
                {busy ? "检测中" : "重新检测"}
              </button>
            )}
          </div>
        )}
      </section>
      <div className="openTools">
        <button onClick={() => navigate("英雄研究")}>
          <BookOpen />
          英雄研究<small>查看分路与强势期</small>
        </button>
        <button onClick={() => navigate("BP 沙盘")}>
          <Swords />
          BP 沙盘<small>推演双方阵容</small>
        </button>
        <button onClick={() => navigate("版本动态")}>
          <Newspaper />
          版本动态<small>追踪加强与削弱</small>
        </button>
      </div>
    </>
  );
}

const queues: Record<number, string> = {
  420: "单 / 双排",
  440: "灵活组排",
  450: "极地大乱斗",
  400: "匹配征召",
  430: "匹配",
  490: "快速匹配",
};
const ids: Record<number, string> = championIds;

export function ClientMatches({
  session,
  search,
  refresh,
  changeLimit,
  ...navigation
}: MatchNavigation & {
  changeLimit: (limit: HistoryLimit) => void;
  session: MatchSession;
  search: () => void;
  refresh: () => void;
}) {
  const { snapshot, status, client } = session;

  const retained = client.state !== "connected";
  const oldHelper = client.state === "connected" && client.historyVersion !== 2;
  const updated =
    snapshot &&
    new Date(snapshot.updated).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  return (
    <MatchList
      {...navigation}
      search={retained && desktop ? undefined : search}
      limit={session.limit ?? 20}
      changeLimit={retained || oldHelper ? undefined : changeLimit}
      result={snapshot?.games}
      source={snapshot?.source}
      loading={status === "loading"}
      refresh={retained ? undefined : refresh}
    >
      {client.state === "connected" && (
        <div className="historySync" role="status">
          <span className="liveDot" />
          <span>
            {session.postGame
              ? "正在等待本局战绩，稍后自动重试"
              : client.activity === "playing"
                ? "对局进行中，结束后自动更新"
                : status === "error"
                  ? "同步暂时中断，稍后自动重试"
                  : status === "loading"
                    ? "正在同步战绩"
                    : client.activity
                      ? "赛后自动更新"
                      : "定时更新战绩"}
          </span>
          {updated && (
            <time dateTime={new Date(snapshot.updated).toISOString()}>
              上次同步 {updated}
            </time>
          )}
        </div>
      )}
      {oldHelper && (
        <p role="status">
          请重启折跃助手并重新连接，使用双段位、扩展场次和十人详情。
        </p>
      )}
      {session.partial && (
        <p role="status">数据源未返回更多可用战绩，已去除重复场次。</p>
      )}
      {retained && snapshot && (
        <p className="snapshotNotice" role="status">
          上次登录 · {updated}{" "}
          {desktop
            ? "更新。重新登录游戏会刷新战绩，退出折跃后清除本次记录。"
            : "更新。战绩仅保留在此页面。再次登录游戏会更新战绩，刷新或关闭此页会清除记录。"}
        </p>
      )}
      {status === "error" && !session.postGame && (
        <p role="status">
          暂时无法读取近期对局。
          {snapshot ? "当前显示上次成功读取的战绩。" : "请稍后重试。"}
        </p>
      )}
    </MatchList>
  );
}

function Summary({ games }: { games: RecentMatch[] }) {
  const stats = historyStats(games);
  return (
    <div className="historyOverview">
      <div>
        <small>胜率</small>
        <strong>{stats.rate}</strong>
        <span>
          {stats.wins} 胜 · {stats.losses} 负
          {stats.remakes > 0 && " · " + stats.remakes + " 重开"}
        </span>
      </div>
      <div title="总击杀 ÷ 总死亡，不计重开">
        <small>KD</small>
        <strong>{stats.kd}</strong>
      </div>
      <div>
        <small>主玩位置</small>
        {stats.lanes.length ? (
          stats.lanes.map(([role, n]) => (
            <span className="topLane" key={role}>
              <b>{role}</b>
              {n} 场
            </span>
          ))
        ) : (
          <span>—</span>
        )}
      </div>
    </div>
  );
}

function GameRow({
  game: g,
  open,
  personal,
}: {
  game: RecentMatch;
  open: () => void;
  personal: boolean;
}) {
  const id = ids[g.champion];
  const label = g.remake ? "重开" : g.win ? "胜利" : "失败";
  const name = hero[id]?.name || "英雄 #" + g.champion;
  const mode = queues[g.queue] || "队列 " + g.queue;
  return (
    <button
      type="button"
      className={
        "localGame " +
        (personal ? "personalGame " : "") +
        (g.remake ? "remake" : g.win ? "win" : "loss")
      }
      onClick={open}
      aria-haspopup="dialog"
      aria-label={`${label} ${name} ${mode} ${g.kills} / ${g.deaths} / ${g.assists} ${personal ? buildLabel(g.items) : ""} 查看详情`}
    >
      <span className="result">{label}</span>
      <Portrait id={id} size={48} square iconOnly />
      <span className="rowMode">{mode}</span>
      <strong className="lineScore">
        {g.kills} / <em>{g.deaths}</em> / {g.assists}
      </strong>
      {personal && <BuildStrip items={g.items} />}
    </button>
  );
}

function MatchRange({
  games,
  source,
  personal,
}: {
  games: RecentMatch[];
  source?: LocalHistorySource;
  personal: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const span = historyRange(games, now);
  const label =
    source === "sgp"
      ? "大区战绩 · SGP"
      : source === "lcu-fallback"
        ? "大区暂不可用 · 已切换到客户端"
        : source === "lcu"
          ? "客户端近期记录"
          : "";
  return (
    <div className="matchRange" aria-label="已加载的全部模式，按北京时间计算">
      {span ? (
        <span>
          {personal ? "最近对局" : "最近公开对局"}{" "}
          <strong>{span.relative}</strong>{" "}
          <time dateTime={span.latest}>{span.latest}</time>
        </span>
      ) : (
        <span>暂无可用对局，无法确定最近活跃时间</span>
      )}
      {span && span.earliest !== span.latest && (
        <span>
          本次查至 <time dateTime={span.earliest}>{span.earliest}</time>
        </span>
      )}
      {label && <small>{label}</small>}
    </div>
  );
}

export function MatchList({
  result,
  source,
  search,
  loading,
  refresh,
  children,
  limit,
  changeLimit,
  ...navigation
}: MatchNavigation & {
  result?: RecentMatch[];
  source?: LocalHistorySource;
  search?: () => void;
  loading: boolean;
  refresh?: () => void;
  children?: React.ReactNode;
  limit: HistoryLimit;
  changeLimit?: (limit: HistoryLimit) => void;
}) {
  const [selected, setSelected] = useState<RecentMatch | null>(null);
  const [offlineLimit, setOfflineLimit] = useState<HistoryLimit>(limit);
  const count = changeLimit ? limit : offlineLimit;
  const [queue, setQueue] = useState<QueueFilter>(0);
  const { games, sample } = matchWindow(result ?? [], count, queue);
  const queueName = queueFilters.find((item) => item.id === queue)!.label;
  return (
    <section className="panel clientMatches">
      <header>
        <div className="matchSearch">
          <h2>近期战绩 {result && <small>{games.length} 场</small>}</h2>
          {search && (
            <button className="plain" onClick={search}>
              <Search size={15} />
              查找召唤师
            </button>
          )}
        </div>
        <div className="historyControls">
          <div
            className="historyLimit queueFilter"
            role="group"
            aria-label="对局队列"
          >
            {queueFilters.map(({ id, label }) => (
              <button
                key={id}
                aria-pressed={queue === id}
                onClick={() => setQueue(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="historyLimit" role="group" aria-label="战绩场次">
            {historyLimits.map((n) => (
              <button
                key={n}
                aria-pressed={n === count}
                disabled={loading || (!changeLimit && n > limit)}
                onClick={() => {
                  if (n !== count) (changeLimit ?? setOfflineLimit)(n);
                }}
              >
                {n} 场
              </button>
            ))}
          </div>
          {refresh && (
            <button
              className="plain"
              aria-label="更新战绩"
              disabled={loading}
              onClick={() => refresh()}
            >
              <RefreshCw size={15} className={loading ? "spin" : ""} />
              更新战绩
            </button>
          )}
        </div>
      </header>
      {children}
      {result && (result.length > 0 || !loading) && (
        <MatchRange
          key={result[0]?.started}
          games={result.slice(0, count)}
          source={
            source ??
            (!navigation.query || navigation.query.region === "local"
              ? "lcu"
              : undefined)
          }
          personal={!navigation.query}
        />
      )}
      {sample ? (
        <>
          <Summary games={games} />
          <div className="historyLegend" role="status">
            <span>
              {loading
                ? "正在更新…"
                : (sample < count
                    ? "已加载 " + sample + " / " + count + " 场"
                    : "近 " + count + " 场") +
                  (queue ? " · " + queueName + " " + games.length + " 场" : "")}
            </span>
            <span>重开不计入统计</span>
          </div>
          {!games.length && !loading && (
            <p className="empty">
              最近 {sample} 场中没有{queueName}对局。
              <button className="plain" onClick={() => setQueue(0)}>
                查看全部
              </button>
            </p>
          )}
          <div className="historyRows">
            {games.map((g) => (
              <GameRow
                key={g.started}
                game={g}
                personal={!navigation.query}
                open={() => setSelected(g)}
              />
            ))}
          </div>
        </>
      ) : loading ? (
        <p role="status">正在读取近期对局…</p>
      ) : null}
      {selected && (
        <MatchBoard
          game={selected}
          {...navigation}
          close={() => setSelected(null)}
        />
      )}
    </section>
  );
}

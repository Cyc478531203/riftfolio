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
import type { RecentMatch } from "@/domain/history";
import type { MatchSession } from "@/domain/matchSession";
import { useWorkspace } from "./context";
import { messages } from "./PlayerPicker";
import { Portrait } from "./ui";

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
  search,
  pair,
}: {
  client: Exclude<ClientView, { state: "connected" }>;
  busy: boolean;
  retry: () => void;
  search: () => void;
  pair?: () => void;
}) {
  const { navigate } = useWorkspace();
  return (
    <>
      <section className="banner lockedMatches">
        <span className="lockLabel">
          <Monitor size={15} />
          {messages[client.state]}
        </span>
        <div role="status">
          <h1>
            {client.state === "checking"
              ? "正在检查登录状态"
              : "查询召唤师战绩"}
          </h1>
          <p>{guidance[client.state]}</p>
        </div>
        <div className="lookupActions">
          <button className="primary" onClick={search}>
            <Search size={16} />
            搜索召唤师 ID
          </button>
          {pair && (
            <button className="secondary" onClick={pair}>
              连接本机助手
            </button>
          )}
          {client.state !== "browser" && client.state !== "checking" && (
            <button className="secondary" onClick={retry} disabled={busy}>
              <RefreshCw size={15} className={busy ? "spin" : ""} />
              {busy ? "检测中" : "重新检测"}
            </button>
          )}
        </div>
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
  refresh,
}: {
  session: MatchSession;
  refresh: () => void;
}) {
  const { snapshot, status, client } = session;

  const retained = client.state !== "connected";
  const updated =
    snapshot &&
    new Date(snapshot.updated).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  return (
    <MatchList
      result={snapshot?.games}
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
      {retained && snapshot && (
        <p className="snapshotNotice" role="status">
          上次登录 · {updated}{" "}
          更新。战绩仅保留在此页面。再次登录游戏会更新战绩，刷新或关闭此页会清除记录。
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

export function MatchList({
  result,
  loading,
  refresh,
  children,
}: {
  result?: RecentMatch[];
  loading: boolean;
  refresh?: () => void;
  children?: React.ReactNode;
}) {
  const wins = result?.filter((g) => g.win).length || 0;
  return (
    <section className="panel clientMatches">
      <header>
        <h2>近期战绩 {result && <small>{result.length} 场</small>}</h2>
        {refresh && (
          <button className="plain" disabled={loading} onClick={refresh}>
            <RefreshCw size={15} className={loading ? "spin" : ""} /> 更新战绩
          </button>
        )}
      </header>
      {children}
      {!!result?.length && (
        <p className="matchScore">
          {wins} 胜 · {result.length - wins} 负　胜率{" "}
          {Math.round((wins / result.length) * 100)}%
        </p>
      )}
      {result ? (
        result.length === 0 ? (
          <p>暂无可展示的近期对局。</p>
        ) : (
          result.map((g, i) => {
            const id = ids[g.champion];
            return (
              <div
                key={g.started + "-" + i}
                className={"localGame " + (g.win ? "win" : "loss")}
              >
                <strong className="result">{g.win ? "胜利" : "失败"}</strong>
                <span>
                  {id && <Portrait id={id} size={34} />}
                  {hero[id]?.name || "英雄 #" + g.champion}
                </span>
                <strong>
                  {g.kills} / {g.deaths} / {g.assists}
                </strong>
                <small>{queues[g.queue] || "队列 " + g.queue}</small>
                <small>
                  {Math.floor(g.seconds / 60)}:
                  {String(g.seconds % 60).padStart(2, "0")}
                </small>
                <small>{new Date(g.started).toLocaleDateString("zh-CN")}</small>
              </div>
            );
          })
        )
      ) : loading ? (
        <p role="status">正在读取本机近期对局…</p>
      ) : null}
    </section>
  );
}

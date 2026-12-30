import {
  BookOpen,
  LockKeyhole,
  RefreshCw,
  Swords,
  Newspaper,
} from "lucide-react";
import { hero } from "@/domain/champions";
import championIds from "@/domain/championIds.json";
import { type ClientView } from "@/domain/identity";
import type { MatchSession } from "@/domain/matchSession";
import { useWorkspace } from "./context";
import { messages } from "./PlayerPicker";
import { Portrait } from "./ui";

const guidance = {
  checking: "正在确认本机登录状态，请稍候。",
  browser:
    "独立网页无法直接读取你的游戏客户端。请在电脑上启动本机助手并打开本地预览。",
  offline: "请在本机打开英雄联盟并登录，页面会自动更新。",
  waiting: "请在游戏客户端完成登录，随后将自动加载战绩。",
  multiple: "请只保留一个客户端，或在本机配置游戏目录。",
  certificate: "请检查本机网络和客户端证书，稍后重试。",
  unavailable: "请确认客户端运行正常，页面会自动重试。",
};

export function LockedMatches({
  client,
  busy,
  retry,
}: {
  client: Exclude<ClientView, { state: "connected" }>;
  busy: boolean;
  retry: () => void;
}) {
  const { navigate } = useWorkspace();
  return (
    <>
      <section className="banner lockedMatches">
        <span className="lockLabel">
          <LockKeyhole size={15} />
          {messages[client.state]}
        </span>
        <div role="status">
          <h1>
            {client.state === "checking"
              ? "正在检查登录状态"
              : "暂时无法查看战绩"}
          </h1>
          <p>{guidance[client.state]}</p>
        </div>
        {client.state !== "browser" && client.state !== "checking" && (
          <button className="secondary" onClick={retry} disabled={busy}>
            <RefreshCw size={15} className={busy ? "spin" : ""} />
            {busy ? "检测中" : "重新检测"}
          </button>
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
  refresh,
}: {
  session: MatchSession;
  refresh: () => void;
}) {
  const { snapshot, status, client } = session;
  const result = snapshot?.games;
  const retained = client.state !== "connected";
  return (
    <section className="panel clientMatches">
      <header>
        <h2>近期战绩 {result && <small>{result.length} 场</small>}</h2>
        {!retained && (
          <button
            className="plain"
            disabled={status === "loading"}
            onClick={refresh}
          >
            <RefreshCw
              size={15}
              className={status === "loading" ? "spin" : ""}
            />{" "}
            更新战绩
          </button>
        )}
      </header>
      {retained && snapshot && (
        <p className="snapshotNotice" role="status">
          上次登录 ·{" "}
          {new Date(snapshot.updated).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
          })}{" "}
          更新。战绩仅保留在此页面。再次登录游戏会更新战绩，刷新或关闭此页会清除记录。
        </p>
      )}
      {status === "error" && (
        <p role="status">
          暂时无法读取近期对局。
          {result ? "当前显示上次成功读取的战绩。" : "请稍后重试。"}
        </p>
      )}
      {result ? (
        result.length === 0 ? (
          <p>客户端暂无近期对局。</p>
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
      ) : status === "loading" ? (
        <p role="status">正在读取本机近期对局…</p>
      ) : null}
    </section>
  );
}

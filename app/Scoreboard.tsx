import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, RefreshCw, X } from "lucide-react";
import { hero } from "@/domain/champions";
import { championByNumber } from "@/domain/preferences";
import type { Query } from "@/domain/lookup";
import type { RecentMatch, Scoreboard, ScoreRow } from "@/domain/history";
import { RunePair } from "./RunePair";
import { Portrait } from "./ui";

export interface MatchNavigation {
  query?: Query;
  loadDetail: (
    game: RecentMatch,
    query: Query | undefined,
    signal: AbortSignal,
  ) => Promise<Scoreboard>;
  visit: (query: Query, signal: AbortSignal) => Promise<void>;
}

function scores(p: ScoreRow) {
  return (
    <strong
      className="lineScore"
      aria-label={
        "击杀 " + p.kills + " 死亡 " + p.deaths + " 助攻 " + p.assists
      }
    >
      {p.kills} / <em>{p.deaths}</em> / {p.assists}
    </strong>
  );
}

export function MatchBoard({
  game,
  query,
  loadDetail,
  visit,
  close,
}: MatchNavigation & { game: RecentMatch; close: () => void }) {
  const [data, setData] = useState<Scoreboard | undefined>(game.scoreboard);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [opening, setOpening] = useState<ScoreRow>();
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      pending.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (game.scoreboard) return;
    const controller = new AbortController();
    loadDetail(game, query, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(
            err instanceof Error && err.name === "Error"
              ? err.message
              : "读取详情超时，请稍后再试。",
          );
      });
    return () => controller.abort();
  }, [game, query, loadDetail, attempt]);
  async function open(row: ScoreRow) {
    if (opening || !row.name || !row.tag) return;
    const controller = new AbortController();
    pending.current = controller;
    setNotice("");
    setOpening(row);
    try {
      await visit(
        { name: row.name, tag: row.tag, region: query?.region ?? "local" },
        controller.signal,
      );
      if (!controller.signal.aborted) close();
    } catch (e) {
      if (!controller.signal.aborted)
        setNotice(
          e instanceof Error && e.name === "Error"
            ? e.message
            : "暂时无法访问该主页。",
        );
    } finally {
      if (!controller.signal.aborted) setOpening(undefined);
    }
  }
  const remake = game.remake || data?.remake;
  const candidates = data?.players.filter(
    (p) => p.champion === game.champion && (remake || p.win === game.win),
  );
  const subject = candidates?.length === 1 ? candidates[0] : undefined;
  return (
    <dialog
      className="scoreDialog"
      ref={dialog}
      onCancel={close}
      aria-label="对局详情"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="scoreBody">
        <header>
          <h2>
            对局详情 <small>双方战绩与符文</small>
          </h2>
          <button className="icon" aria-label="关闭对局详情" onClick={close}>
            <X size={20} />
          </button>
        </header>
        {opening && (
          <div className="scorePending" role="status">
            <RefreshCw size={15} className="spin" />
            <span>
              正在读取 {opening.name}#{opening.tag} 的公开战绩…
            </span>
            <button
              onClick={() => {
                pending.current?.abort();
                setOpening(undefined);
              }}
            >
              取消
            </button>
          </div>
        )}
        {notice && (
          <p role="alert" className="scoreAlert">
            {notice}
          </p>
        )}
        {data ? (
          <>
            <p className="scoreHint">
              点击玩家名查看公开主页，点按符文查看名称。
            </p>
            {(["blue", "red"] as const).map((side) => {
              const rows = data.players.filter((row) => row.side === side);
              const kills = rows.reduce((sum, p) => sum + p.kills, 0);
              return (
                <section key={side} className="teamScores" data-team={side}>
                  <header>
                    <h3>
                      {side === "blue" ? "蓝方" : "红方"} ·{" "}
                      {remake ? "重开" : rows[0]?.win ? "胜利" : "失败"}
                    </h3>
                    <span>{kills} 击杀</span>
                  </header>
                  {rows.map((p, i) => {
                    const champ = championByNumber[p.champion];
                    const highlighted = p === subject;
                    const lane =
                      highlighted && !query ? (game.lane ?? p.lane) : p.lane;
                    return (
                      <div
                        key={i}
                        className={
                          "scoreRow" + (highlighted ? " focusPlayer" : "")
                        }
                      >
                        <div className="rowIdentity">
                          {hero[champ] && (
                            <Portrait id={champ} size={38} square />
                          )}
                          <div>
                            {p.name && p.tag ? (
                              <button
                                disabled={!!opening}
                                onClick={() => open(p)}
                                aria-label={
                                  "访问 " + p.name + "#" + p.tag + " 的主页"
                                }
                              >
                                <b>{p.name}</b>
                                <span>#{p.tag}</span>
                                <ArrowUpRight size={14} />
                              </button>
                            ) : (
                              <span>未提供玩家 ID</span>
                            )}
                            <small>
                              {hero[champ]?.name ?? "英雄 #" + p.champion}
                              {lane ? " · " + lane : ""}
                            </small>
                          </div>
                        </div>
                        {scores(p)}
                        <RunePair
                          keystone={p.keystone}
                          secondaryStyle={p.secondaryStyle}
                        />
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </>
        ) : error ? (
          <div className="scoreError">
            <p role="alert">{error}</p>
            <button
              className="secondary"
              onClick={() => {
                setError("");
                setAttempt(attempt + 1);
              }}
            >
              <RefreshCw size={15} />
              重试
            </button>
          </div>
        ) : (
          <p role="status">正在读取双方对局数据…</p>
        )}
      </div>
    </dialog>
  );
}

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { profilePath, historyPath, type ClientStatus } from "@/domain/identity";
import {
  initialSession,
  matchSession,
  nextHistoryDelay,
} from "@/domain/matchSession";
import type { RecentMatch } from "@/domain/history";

import {
  companionURL,
  lookupPath,
  previewOrigin,
  webOrigin,
  sameID,
  type Lookup,
  type Query,
} from "@/domain/lookup";

declare const __RIFT_STANDALONE__: boolean;
declare const __LOCAL_LEAGUE__: boolean;
function localRequest(
  link: string,
  path: string,
  signal: AbortSignal,
  extra: Record<string, string> = {},
) {
  return fetch((link ? companionURL : "") + path, {
    headers: {
      "X-Riftfolio-Local": "1",
      ...(link ? { "X-Rift-Link": link } : {}),
      ...extra,
    },
    cache: "no-store",
    mode: link ? "cors" : "same-origin",
    referrerPolicy: "no-referrer",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
}

export function useLocalClient() {
  const [session, dispatch] = useReducer(matchSession, initialSession);
  const [link, setLink] = useState("");
  const disconnect = useCallback(() => {
    setLink("");
    dispatch({ type: "exit" });
  }, []);
  const [busy, setBusy] = useState(false);
  const check = useRef<() => void>(() => {});
  const retry = useCallback(() => check.current(), []);
  useEffect(() => {
    if (!link && (!__LOCAL_LEAGUE__ || location.hostname !== "127.0.0.1")) {
      dispatch({ type: "client", client: { state: "browser" } });
      return;
    }
    let running: AbortController | undefined;
    let previous = "";
    async function poll(manual = false) {
      if (running) return;
      const request = new AbortController();
      running = request;
      if (manual) setBusy(true);
      try {
        const res = await localRequest(link, profilePath, request.signal);
        if (!res.ok) throw Error();
        const body = await res.text();
        if (!request.signal.aborted && previous !== body) {
          const client = JSON.parse(body) as ClientStatus;
          if (
            client.state === "connected" &&
            (!client.player?.id || !client.epoch)
          )
            throw Error();
          dispatch({ type: "client", client });
          previous = body;
        }
      } catch {
        if (!request.signal.aborted) {
          // An offline game still gets a valid response from the helper.
          // A stopped Riftfolio helper ends the local viewing session.
          previous = "";
          dispatch({ type: "exit" });
          if (link) setLink("");
          else dispatch({ type: "client", client: { state: "unavailable" } });
        }
      } finally {
        if (running === request) {
          running = undefined;
          setBusy(false);
        }
      }
    }
    function stop() {
      running?.abort();
      running = undefined;
      previous = "";
    }
    function exit() {
      stop();
      setLink("");
      dispatch({ type: "exit" });
    }
    function resume() {
      void poll();
    }
    check.current = () => void poll(true);
    resume();
    const timer = setInterval(resume, 5000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", exit);
    window.addEventListener("pageshow", resume);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", exit);
      window.removeEventListener("pageshow", resume);
    };
  }, [link]);
  const { client, revision } = session;
  const id = client.state === "connected" ? client.player.id : null;
  const delay = nextHistoryDelay(session);
  useEffect(() => {
    if (delay === null) return;
    const timer = setTimeout(() => dispatch({ type: "refresh" }), delay);
    return () => clearTimeout(timer);
  }, [delay, revision]);
  useEffect(() => {
    if (!id) return;
    const request = new AbortController();
    async function load(account: string) {
      try {
        const res = await localRequest(link, historyPath, request.signal, {
          "X-Rift-Account": account,
        });
        if (!res.ok) {
          if (res.status === 401 && !request.signal.aborted) retry();
          throw Error();
        }
        const { games } = (await res.json()) as { games: RecentMatch[] };
        if (!Array.isArray(games)) throw Error();
        if (!request.signal.aborted)
          dispatch({ type: "loaded", revision, games, now: Date.now() });
      } catch {
        if (!request.signal.aborted) dispatch({ type: "failed", revision });
      }
    }
    void load(id);
    return () => request.abort();
  }, [id, revision, retry, link]);
  const canPair =
    client.state === "browser" &&
    __RIFT_STANDALONE__ &&
    [previewOrigin, webOrigin].includes(location.origin);
  async function connect(code: string, signal: AbortSignal) {
    if (!canPair || !/^[0-9a-f]{16}$/.test(code))
      return "请输入助手窗口中的 16 位连接码。";
    try {
      const res = await localRequest(code, profilePath, signal);
      if (res.status === 403) return "连接码不正确，或助手与当前网址不匹配。";
      if (!res.ok || !((await res.json()) as ClientStatus)?.state)
        throw Error();
      if (!signal.aborted) setLink(code);
      return "";
    } catch {
      return "未连接到助手。请确认助手已启动、网址一致，且浏览器允许访问本地网络。";
    }
  }
  async function lookup(query: Query, signal: AbortSignal): Promise<Lookup> {
    let res: Response;
    if (query.region === "local") {
      if (!id || (!link && !__LOCAL_LEAGUE__))
        throw Error("请先连接并登录英雄联盟客户端。");
      res = await localRequest(link, lookupPath, signal, {
        "X-Rift-Account": id,
        "X-Rift-Search": encodeURIComponent(JSON.stringify(query)),
      });
    } else {
      res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
        mode: "same-origin",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
    }
    if (!res.ok) {
      const reasons: Record<number, string> = {
        400: "请检查玩家名和编号。",
        401: "本机账号已变化，请重新登录后查询。",
        403: "该玩家的战绩未公开或无法确认公开状态。",
        404: "未找到该玩家，请核对大区和完整 ID。",
        429: "查询过于频繁，请稍后重试。",
        503:
          query.region === "cn"
            ? "国服线上数据源尚未接入。可在电脑上连接助手，登录后选择「本机所在区」。"
            : query.region === "local"
              ? "本机客户端暂时无法读取该玩家。"
              : "该大区尚未配置 Riot 数据服务。",
      };
      throw Error(
        reasons[res.status] || "暂时无法读取这个大区的战绩，请稍后重试。",
      );
    }
    const data = (await res.json()) as Lookup;
    if (
      !data?.player ||
      !sameID(query, data.player) ||
      !Array.isArray(data.games)
    )
      throw Error("返回的战绩与查询不符。");
    return data;
  }
  return {
    pairing: { canPair, paired: !!link, connect, disconnect },
    lookup,
    client,
    session,
    busy,
    retry,
    refreshHistory: () => dispatch({ type: "refresh" }),
  };
}

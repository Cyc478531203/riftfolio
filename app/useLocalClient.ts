import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { watchSignals } from "./clientEvents";
import { desktop, desktopRequest, watchDesktop } from "./desktopBridge";
import {
  profilePath,
  historyPath,
  watchPath,
  pairPath,
  type ClientStatus,
  type ClientSignal,
} from "@/domain/identity";
import {
  initialSession,
  matchSession,
  nextHistoryDelay,
} from "@/domain/matchSession";
import {
  detailPath,
  isPracticeGame,
  type RecentMatch,
  type HistoryLimit,
  type LocalHistorySource,
  type Scoreboard,
} from "@/domain/history";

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
class IncompletePage extends Error {}
function localRequest(
  link: string,
  path: string,
  signal: AbortSignal,
  extra: Record<string, string> = {},
) {
  if (desktop) return desktopRequest(path, signal, extra);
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
    signal:
      path === watchPath
        ? signal
        : AbortSignal.any([
            signal,
            AbortSignal.timeout(path === profilePath ? 15000 : 30000),
          ]),
  });
}

export function useLocalClient() {
  const [session, dispatch] = useReducer(matchSession, initialSession);
  const [link, setLink] = useState("");
  const [live, setLive] = useState(false);
  const [launchError, setLaunchError] = useState(false);
  const [pendingTicket, setPendingTicket] = useState(() => {
    if (
      desktop ||
      typeof location === "undefined" ||
      !__RIFT_STANDALONE__ ||
      ![previewOrigin, webOrigin].includes(location.origin)
    )
      return "";
    return /^#rift-open=([0-9a-f]{32})$/.exec(location.hash)?.[1] ?? "";
  });
  const [pairingBusy, setPairingBusy] = useState(false);
  useEffect(() => {
    if (!pendingTicket) return;
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  }, [pendingTicket]);
  async function acceptTicket() {
    if (!pendingTicket || pairingBusy || !canPair) return;
    setPairingBusy(true);
    try {
      const response = await localRequest(
        pendingTicket,
        pairPath,
        AbortSignal.timeout(10000),
      );
      if (!response.ok) throw Error();
      const payload = (await response.json()) as { link?: string };
      if (!payload.link || !/^[0-9a-f]{16}$/.test(payload.link)) throw Error();
      setLink(payload.link);
    } catch {
      setLaunchError(true);
    } finally {
      setPendingTicket("");
      setPairingBusy(false);
    }
  }
  const disconnect = useCallback(() => {
    setLink("");
    dispatch({ type: "exit" });
  }, []);
  const [busy, setBusy] = useState(false);
  const check = useRef<() => void>(() => {});
  const retry = useCallback(() => check.current(), []);
  useEffect(() => {
    if (
      !desktop &&
      !link &&
      (!__LOCAL_LEAGUE__ || location.hostname !== "127.0.0.1")
    ) {
      dispatch({ type: "client", client: { state: "browser" } });
      return;
    }
    const channel = new AbortController();
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let queued = false;
    let running: AbortController | undefined;
    let previous = "";
    async function poll(manual = false) {
      if (running || channel.signal.aborted) return;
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
          if (queued) {
            queued = false;
            void poll();
          }
        }
      }
    }
    function stop() {
      channel.abort();
      clearTimeout(reconnect);
      queued = false;
      running?.abort();
      running = undefined;
      previous = "";
      setLive(false);
    }
    function receive(message: ClientSignal) {
      if (channel.signal.aborted) return;
      if (message === "live" || message === "fallback") {
        setLive(message === "live");
        return;
      }
      if (message === "reset") {
        running?.abort();
        running = undefined;
        previous = "";
        queued = false;
        dispatch({ type: "client", client: { state: "waiting" } });
      }
      if (running) queued = true;
      else void poll();
    }
    async function subscribe() {
      if (desktop) return watchDesktop(channel.signal, receive);
      await watchSignals(
        () => localRequest(link, watchPath, channel.signal),
        channel.signal,
        receive,
      );
      if (channel.signal.aborted) return;
      setLive(false);
      reconnect = setTimeout(subscribe, 10000);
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
    void subscribe();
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
  const { client, revision, limit = 20 } = session;
  const id = client.state === "connected" ? client.player.id : null;
  const epoch = client.state === "connected" ? client.epoch : null;
  const delay = nextHistoryDelay(session);
  const loading = session.status === "loading";
  useEffect(() => {
    if (delay === null) return;
    const timer = setTimeout(() => dispatch({ type: "refresh" }), delay);
    return () => clearTimeout(timer);
  }, [delay, revision]);
  useEffect(() => {
    if (!id || !loading) return;
    const request = new AbortController();
    async function load(account: string) {
      try {
        const res = await localRequest(link, historyPath, request.signal, {
          "X-Rift-Account": account,
          ...(limit === 20 ? {} : { "X-Rift-Count": String(limit) }),
        });
        if (!res.ok) {
          if (res.status === 401 && !request.signal.aborted) retry();
          throw Error();
        }
        const { games, partial, source } = (await res.json()) as {
          games: RecentMatch[];
          source?: LocalHistorySource;
          partial?: boolean;
        };
        if (!Array.isArray(games)) throw Error();
        if (!request.signal.aborted)
          dispatch({
            type: "loaded",
            revision,
            games,
            partial,
            source,
            now: Date.now(),
          });
      } catch {
        if (!request.signal.aborted) dispatch({ type: "failed", revision });
      }
    }
    void load(id);
    return () => request.abort();
  }, [id, revision, retry, link, limit, loading]);
  const canPair =
    !desktop &&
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
      if (!signal.aborted) {
        setLaunchError(false);
        setPendingTicket("");
        setLink(code);
      }
      return "";
    } catch {
      return "未连接到助手。请确认助手已启动、网址一致，且浏览器允许访问本地网络。";
    }
  }
  const loadDetail = useCallback(
    async (
      game: RecentMatch,
      query: Query | undefined,
      signal: AbortSignal,
    ): Promise<Scoreboard> => {
      if (game.scoreboard) return game.scoreboard;
      if (query && query.region !== "local")
        throw Error("此大区的数据源未提供本场的十人详情。");
      if (!id || (!desktop && !link && !__LOCAL_LEAGUE__))
        throw Error(
          desktop
            ? "重新登录游戏后可加载对局详情。"
            : "重新登录并连接客户端后可加载对局详情。",
        );
      const { started, champion, page, sgpPage } = game;
      const response = await localRequest(link, detailPath, signal, {
        "X-Rift-Account": id,
        "X-Rift-Search": encodeURIComponent(
          JSON.stringify({ started, champion, page, sgpPage, query }),
        ),
      });
      if (response.status === 401) {
        retry();
        throw Error("本机账号已变化，请刷新战绩。");
      }
      if (response.status === 404)
        throw Error("未找到本场详情，请刷新战绩后重试。");
      if (response.status === 403)
        throw Error("详情未公开，或当前助手版本过旧。");
      if (!response.ok) throw Error("当前无法读取本场的完整十人详情。");
      const data = (await response.json()) as Scoreboard;
      if (!Array.isArray(data?.players) || data.players.length !== 10)
        throw Error("本场未提供完整的十人数据。");
      if (!query && epoch && !signal.aborted)
        dispatch({ type: "details", game, board: data, epoch });
      return data;
    },
    [id, link, retry, epoch],
  );

  async function lookupPage(
    query: Query,
    signal: AbortSignal,
    limit: HistoryLimit,
    offset: number,
  ): Promise<Lookup> {
    let res: Response;
    if (desktop && (!id || query.region !== "local"))
      throw Error("请登录游戏后查询本机所在区的公开战绩。");
    if (query.region === "local") {
      if (!id || (!desktop && !link && !__LOCAL_LEAGUE__))
        throw Error("请先连接并登录英雄联盟客户端。");
      res = await localRequest(link, lookupPath, signal, {
        "X-Rift-Account": id,
        "X-Rift-Search": encodeURIComponent(JSON.stringify(query)),
        ...(limit === 20 ? {} : { "X-Rift-Count": String(limit) }),
      });
    } else {
      res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...query, limit, offset }),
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
        502:
          query.region === "local"
            ? "客户端未返回可验证的召唤师资料或战绩，请稍后重试。"
            : "上游战绩服务暂时无法返回完整数据。",
        429: "查询过于频繁，请稍后重试。",
        503:
          query.region === "cn"
            ? "国服线上数据源尚未接入。可在电脑上连接助手，登录后选择「本机所在区」。"
            : query.region === "local"
              ? "本机客户端暂时无法读取该玩家。"
              : "该大区尚未配置 Riot 数据服务。",
      };
      const message =
        reasons[res.status] || "暂时无法读取这个大区的战绩，请稍后重试。";
      if (offset > 0 && [429, 502, 503, 504].includes(res.status))
        return Promise.reject(new IncompletePage(message));
      throw Error(message);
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
  async function lookup(
    query: Query,
    signal: AbortSignal,
    limit: HistoryLimit = 20,
  ): Promise<Lookup> {
    const data = await lookupPage(query, signal, limit, 0);
    let more = data.more;
    for (let offset = 20; more && offset < limit; offset += 20) {
      try {
        const page = await lookupPage(query, signal, limit, offset);
        data.games.push(...page.games);
        data.partial = !!(data.partial || page.partial);
        more = page.more;
      } catch (error) {
        if (signal.aborted || !(error instanceof IncompletePage)) throw error;
        data.partial = true;
        break;
      }
    }
    data.games = [
      ...new Map(
        data.games
          .filter((game) => !isPracticeGame(game))
          .map((game) => [game.started, game]),
      ).values(),
    ]
      .sort((a, b) => b.started - a.started)
      .slice(0, limit);
    return data;
  }
  return {
    setHistoryLimit: (limit: HistoryLimit) =>
      dispatch({ type: "limit", limit }),
    loadDetail,
    pairing: {
      canPair,
      paired: !!link,
      live,
      launchError,
      pairingBusy,
      acceptTicket: pendingTicket ? acceptTicket : undefined,
      connect,
      disconnect,
    },
    lookup,
    client,
    session,
    busy,
    retry,
    refreshHistory: () => dispatch({ type: "refresh" }),
  };
}

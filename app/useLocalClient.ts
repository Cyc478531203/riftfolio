import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { profilePath, historyPath, type ClientStatus } from "@/domain/identity";
import { initialSession, matchSession } from "@/domain/matchSession";
import type { RecentMatch } from "@/domain/history";

declare const __LOCAL_LEAGUE__: boolean;
function localRequest(
  path: string,
  signal: AbortSignal,
  extra: Record<string, string> = {},
) {
  return fetch(path, {
    headers: { "X-Riftfolio-Local": "1", ...extra },
    cache: "no-store",
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
}

export function useLocalClient() {
  const [session, dispatch] = useReducer(matchSession, initialSession);
  const [busy, setBusy] = useState(false);
  const check = useRef<() => void>(() => {});
  const retry = useCallback(() => check.current(), []);
  useEffect(() => {
    if (!__LOCAL_LEAGUE__ || location.hostname !== "127.0.0.1") {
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
        const res = await localRequest(profilePath, request.signal);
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
          dispatch({ type: "client", client: { state: "unavailable" } });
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
  }, []);
  const { client, revision } = session;
  const id = client.state === "connected" ? client.player.id : null;
  useEffect(() => {
    if (!id) return;
    const request = new AbortController();
    async function load(account: string) {
      try {
        const res = await localRequest(historyPath, request.signal, {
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
  }, [id, revision, retry]);
  return {
    client,
    session,
    busy,
    retry,
    refreshHistory: () => dispatch({ type: "refresh" }),
  };
}

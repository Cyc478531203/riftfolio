import { useEffect, useState } from "react";
import { profilePath, type ClientStatus } from "@/domain/identity";

declare const __LOCAL_LEAGUE__: boolean;

export function useLocalClient() {
  const [client, setClient] = useState<ClientStatus | null>(null);
  useEffect(() => {
    if (!__LOCAL_LEAGUE__ || location.hostname !== "127.0.0.1") return;
    const lifetime = new AbortController();
    let busy = false;
    let previous = "";
    async function poll() {
      if (busy || document.hidden || lifetime.signal.aborted) return;
      busy = true;
      try {
        const res = await fetch(profilePath, {
          headers: { "X-Riftfolio-Local": "1" },
          cache: "no-store",
          mode: "same-origin",
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.any([
            lifetime.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!res.ok) throw Error();
        const body = await res.text();
        if (!lifetime.signal.aborted && previous !== body) {
          setClient(JSON.parse(body) as ClientStatus);
          previous = body;
        }
      } catch {
        previous = "";
        if (!lifetime.signal.aborted) setClient({ state: "unavailable" });
      } finally {
        busy = false;
      }
    }
    void poll();
    const timer = setInterval(poll, 5000);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      lifetime.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, []);
  return client;
}

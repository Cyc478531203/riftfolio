import type { ClientSignal } from "@/domain/identity";
declare const __RIFT_DESKTOP__: boolean;
// This constant is compiled into the Windows app only. Visiting a website
// with a particular hash, query or user agent cannot select desktop mode.
export const desktop =
  typeof __RIFT_DESKTOP__ !== "undefined" && __RIFT_DESKTOP__;

type WebView = EventTarget & { postMessage(message: string): void };
function channel() {
  const port = (window as Window & { chrome?: { webview?: WebView } }).chrome
    ?.webview;
  if (!desktop || !port) throw Error("Desktop host unavailable");
  return port;
}
export function desktopRequest(
  path: string,
  signal: AbortSignal,
  headers: Record<string, string> = {},
): Promise<Response> {
  const port = channel();
  const id = crypto.randomUUID();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
  return new Promise((resolve, reject) => {
    function finish() {
      port.removeEventListener("message", receive);
      deadline.removeEventListener("abort", cancel);
    }
    function cancel() {
      finish();
      reject(deadline.reason);
    }
    function receive(event: Event) {
      const reply = (event as MessageEvent).data;
      if (reply?.id !== id) return;
      finish();
      resolve(Response.json(reply.data ?? null, { status: reply.status }));
    }
    if (deadline.aborted) return cancel();
    port.addEventListener("message", receive);
    deadline.addEventListener("abort", cancel, { once: true });
    try {
      port.postMessage(JSON.stringify({ id, path, headers }));
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
export function watchDesktop(
  signal: AbortSignal,
  notify: (event: ClientSignal) => void,
) {
  const port = channel();
  function receive(event: Event) {
    const message = (event as MessageEvent).data?.signal;
    if (
      message === "live" ||
      message === "fallback" ||
      message === "reset" ||
      message === "refresh"
    )
      notify(message);
  }
  port.addEventListener("message", receive);
  signal.addEventListener(
    "abort",
    () => port.removeEventListener("message", receive),
    { once: true },
  );
  port.postMessage("subscribe");
}
export function startCompatibleReader() {
  channel().postMessage("request-reader-permission");
}

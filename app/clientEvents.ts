import type { ClientSignal } from "@/domain/identity";

// A streaming fetch keeps the link in a request header. EventSource would
// require putting credentials in the URL or a cookie.
export async function watchSignals(
  open: () => Promise<Response>,
  signal: AbortSignal,
  notify: (signal: ClientSignal) => void,
) {
  let stream: ReadableStreamDefaultReader<string> | undefined;
  try {
    const response = await open();
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get("content-type")?.startsWith("text/plain")
    )
      return;
    stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    while (!signal.aborted) {
      const { value, done } = await stream.read();
      if (done || signal.aborted) break;
      const lines = (pending + value).split("\n");
      pending = lines.pop()!;
      if (pending.length > 32) break;
      for (const line of lines) {
        if (
          line === "live" ||
          line === "fallback" ||
          line === "refresh" ||
          line === "reset"
        )
          notify(line);
      }
    }
  } catch {
    /* Older helpers and interrupted streams use the profile fallback. */
  } finally {
    await stream?.cancel().catch(() => {});
  }
}

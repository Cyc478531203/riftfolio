import { localLogger } from "../logs/local";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  companionHost,
  companionPort,
  webOrigin,
  previewOrigin,
} from "../../domain/lookup";
import { bridge } from "./bridge";

const code = randomBytes(8).toString("hex");
const preview = process.argv.includes("--preview");
const launchTicket = process.argv.includes("--open")
  ? randomBytes(16).toString("hex")
  : undefined;
const server = bridge(code, preview, undefined, launchTicket);

function launch(ticket: string) {
  // Only the two configured origins are allowed. The fragment isn't sent to
  // the web server. The helper accepts it once, for no longer than a minute.
  const target =
    (preview ? previewOrigin : webOrigin) + "/#rift-open=" + ticket;
  const failed = (error: Error | null) => {
    if (error) console.warn("无法自动打开网页，请手动访问上方地址并连接。");
  };
  if (process.platform === "win32") {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Start-Process -FilePath $env:RIFTFOLIO_OPEN_URL -WindowStyle Normal",
      ],
      {
        windowsHide: true,
        env: { ...process.env, RIFTFOLIO_OPEN_URL: target },
      },
      failed,
    );
  } else {
    execFile(
      process.platform === "darwin" ? "open" : "xdg-open",
      [target],
      failed,
    );
  }
}
const log = localLogger("companion");
server.prependListener("request", log.observe);
server.once("close", () => log.lifecycle("stopped"));
server.on("error", () => {
  log.lifecycle("listen_failed");
  console.error("折跃助手启动失败，请确认端口未被占用，且只运行一个助手。");
  process.exitCode = 1;
});
server.listen(companionPort, companionHost, () => {
  log.lifecycle("started");
  console.log("折跃助手正在运行，请保持此窗口打开。按 Ctrl+C 退出。");
  if (process.argv.includes("--sgp"))
    console.log("已开启国服历史查询，优先从当前大区读取公开战绩。");
  console.log(
    "请仅在 " +
      (preview ? previewOrigin : webOrigin) +
      " 点击「连接本机助手」。",
  );
  console.log("本次连接码（请勿分享）", code.match(/.{4}/g)!.join("-"));
  if (launchTicket) launch(launchTicket);
});
function stop() {
  server.close();
  server.closeAllConnections();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

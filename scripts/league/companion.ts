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
const server = bridge(code, preview);
server.on("error", () => {
  console.error("折跃助手启动失败，请确认端口未被占用，且只运行一个助手。");
  process.exitCode = 1;
});
server.listen(companionPort, companionHost, () => {
  console.log("折跃助手正在运行，请保持此窗口打开。按 Ctrl+C 退出。");
  console.log(
    "请仅在 " +
      (preview ? previewOrigin : webOrigin) +
      " 点击「连接本机助手」。",
  );
  console.log("本次连接码（请勿分享）", code.match(/.{4}/g)!.join("-"));
});

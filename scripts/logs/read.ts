import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEntry } from "../../lib/runtime-log";
import { logDir } from "./local";

const problems = process.argv.includes("--problems");
const events: LogEntry[] = [];
const labels: Record<string, string> = {
  started: "启动",
  stopped: "停止",
  listen_failed: "监听失败",
  aborted: "请求中断",
  connected: "游戏已登录",
  offline: "客户端未启动",
  waiting: "等待登录",
  unavailable: "客户端不可用",
  permissions: "客户端权限不匹配",
  noSession: "本机连接尚未就绪",
  multiple: "多个客户端",
  certificate: "证书校验失败",
  provider_not_configured: "数据源未配置",
  upstream_failed: "上游数据异常",
  client_unavailable: "客户端读取失败",
  server_error: "服务器异常",
  rate_limited: "查询过于频繁",
  forbidden: "访问被拒绝",
  login_required: "需要登录",
  not_found: "未找到",
  invalid_request: "无效请求",
  ok: "成功",
};
for (const service of ["app", "companion"]) {
  for (const suffix of [".1", ""]) {
    let text: string;
    try {
      text = readFileSync(join(logDir, service + ".jsonl" + suffix), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        console.error("无法读取 " + service + " 日志。");
      continue;
    }
    for (const line of text.split("\n")) {
      if (!line) continue;
      try {
        const event = JSON.parse(line) as LogEntry;
        if (
          event.app === "riftfolio" &&
          typeof event.timestamp === "string" &&
          (!problems || event.level !== "info")
        )
          events.push(event);
      } catch {
        /* skip incomplete writes */
      }
    }
  }
}
events.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
if (!events.length)
  console.log(
    problems
      ? "暂无警告或错误。"
      : "暂无本机运行日志。请启动本机应用或折跃助手。",
  );
for (const entry of events.slice(-50)) {
  const {
    timestamp,
    level,
    service,
    event,
    method,
    status,
    elapsedMs,
    reason,
  } = entry;
  const time = new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
  const parts = [
    time,
    level,
    service,
    method,
    event,
    status,
    elapsedMs === undefined ? undefined : elapsedMs + "ms",
    labels[reason] ?? reason,
  ];
  console.log(
    parts
      .filter((p) => p !== undefined)
      .join(" ")
      .replace(/[^\p{L}\p{N} .:/_-]/gu, " "),
  );
}

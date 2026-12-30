import { createProfileReader } from "./profile";
import { createHistoryReader } from "./history";
import { sessionReader } from "./client";

// Local diagnostic only. No raw profile, connection data or match rows leave
// the process. The optional exit code also works from a separate Windows window.
const discover = sessionReader();
const client = await createProfileReader(discover)();
if (client.state !== "connected") {
  console.log("客户端状态", client.state);
  process.exitCode = {
    offline: 10,
    waiting: 11,
    multiple: 12,
    unavailable: 13,
    certificate: 14,
    permissions: 15,
    noSession: 16,
  }[client.state];
} else {
  const result = await createHistoryReader(discover)(client.player.id);
  if (result.status !== 200) {
    console.log("已连接，读取战绩失败", result.status);
    process.exitCode = result.status === 401 ? 21 : 22;
  } else {
    const valid = result.games.every(
      (g, i, rows) =>
        g.champion > 0 &&
        typeof g.win === "boolean" &&
        Number.isInteger(g.kills) &&
        Number.isInteger(g.deaths) &&
        Number.isInteger(g.assists) &&
        g.seconds > 0 &&
        (!i || rows[i - 1].started >= g.started),
    );
    console.log("客户端已连接", {
      activity: client.activity ?? "unknown",
      avatar: !!client.player.avatar,
      count: result.games.length,
      valid,
    });
    if (!valid) process.exitCode = 23;
    else if (process.argv.includes("--count-exit-code"))
      process.exitCode = 100 + result.games.length;
  }
}

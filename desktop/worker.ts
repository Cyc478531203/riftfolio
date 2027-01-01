import { connect } from "node:net";
import { createInterface } from "node:readline";
import { desktopReader } from "./reader";
import { profilePath } from "../domain/identity";

const pipe = process.argv[2];
if (!/^Riftfolio-[a-f0-9]{32}$/.test(pipe || "")) process.exit(1);
const socket = connect("\\\\.\\pipe\\" + pipe);
const reader = desktopReader(process.argv.includes("--sgp"));
const send = (payload: unknown) => socket.write(JSON.stringify(payload) + "\n");
let stop: (() => void) | undefined;
let pending = 0;
socket.once("error", () => process.exit(1));
socket.once("close", () => {
  stop?.();
  process.exit(0);
});
createInterface({ input: socket }).on("line", (line) => {
  if (line === "subscribe") {
    stop?.();
    stop = reader.subscribe((signal) => send({ signal }));
    return;
  }
  if (line.length > 2048) return;
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    return;
  }
  if (pending >= 8) {
    send({ id: request?.id, status: 429 });
    return;
  }
  pending++;
  void reader
    .request(request)
    .then((reply) => {
      if (request?.path === profilePath) {
        const profile =
          "data" in reply ? (reply.data as { state?: string } | null) : null;
        socket.write(
          profile?.state === "permissions" ? "permissions\n" : "ordinary\n",
        );
      }
      send(reply);
    })
    .finally(() => pending--);
});

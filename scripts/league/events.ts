import { matchIndex } from "./matchIndex";
import WebSocket from "ws";
import type { ServerResponse } from "node:http";
import type { ClientSignal } from "../../domain/identity";
import { sessionReader, riotRoot, phaseRoute, type Session } from "./client";
import { positionBook } from "./positions";
import { createProfileReader } from "./profile";

const summoner = "/lol-summoner/v1/current-summoner";
const login = "/lol-login/v1/session";
const topics = [summoner, login, phaseRoute].map(
  (uri) => "OnJsonApiEvent" + uri.replaceAll("/", "_"),
);

// No raw client events, identities or session data cross the local bridge.
export function signalFor(raw: string): ClientSignal | undefined {
  try {
    const [opcode, topic, event] = JSON.parse(raw);
    if (opcode !== 8 || !topics.includes(topic) || !event) return;
    const { uri, eventType, data } = event;
    if (uri === summoner || uri === login) {
      if (
        eventType === "Delete" ||
        (uri === login &&
          ["LOGGING_OUT", "LOGGED_OUT", "LoggingOut", "LoggedOut"].includes(
            data?.state,
          ))
      )
        return "reset";
      return "refresh";
    }
    if (uri === phaseRoute) return "refresh";
  } catch {
    /* Ignore malformed and unrelated notifications. */
  }
}

function openEvents(session: Session, ca: string) {
  return new WebSocket("wss://127.0.0.1:" + session.port + "/", {
    ca,
    auth: "riot:" + session.password,
    rejectUnauthorized: true,
    followRedirects: false,
    perMessageDeflate: false,
    maxPayload: 256 * 1024,
    handshakeTimeout: 3500,
  });
}

export function createLiveProfiles(
  discover = sessionReader(),
  root = riotRoot,
  open = openEvents,
  createReader = createProfileReader,
) {
  const listeners = new Set<(event: ClientSignal) => void>();
  let socket: WebSocket | undefined;
  let attached: Session | undefined;
  let verifiedUntil = 0;
  let probing: ReturnType<typeof discover> | undefined;
  let matches = matchIndex();
  let epoch: string | undefined;
  let retryAt = 0;
  let refresh: ReturnType<typeof setTimeout> | undefined;
  let positions = positionBook();
  let reader = createReader(find, root, undefined, positions);

  function send(message: ClientSignal) {
    for (const notify of listeners) notify(message);
  }
  function invalidate() {
    clearTimeout(refresh);
    matches = matchIndex();
    positions = positionBook();
    reader = createReader(find, root, undefined, positions);
    send("reset");
  }
  function detach() {
    clearTimeout(refresh);
    const old = socket;
    socket = undefined;
    attached = undefined;
    verifiedUntil = 0;
    matches = matchIndex();
    old?.terminate();
  }
  function probe() {
    return (probing ??= connect().finally(() => {
      probing = undefined;
    }));
  }
  async function find() {
    // Renew before expiry while the existing authenticated socket is still
    // valid. Concurrent profile and match reads share the same Windows probe.
    if (
      attached &&
      socket?.readyState === WebSocket.OPEN &&
      Date.now() < verifiedUntil
    ) {
      if (verifiedUntil - Date.now() <= 10000)
        void probe().catch(() => {
          verifiedUntil = 0;
        });
      return attached;
    }
    return probe();
  }
  async function connect(): ReturnType<typeof discover> {
    const session = await discover();
    if (!session || session === "multiple") {
      if (socket) {
        detach();
        send("fallback");
      }
      return session;
    }
    if (!listeners.size) return session;
    if (
      socket &&
      session.port === attached?.port &&
      session.password === attached.password
    ) {
      verifiedUntil = Date.now() + 30000;
      return session;
    }
    if (socket) {
      detach();
      send("fallback");
    }
    if (Date.now() < retryAt) return session;
    try {
      const ca = await root();
      if (!listeners.size) return session;
      const client = open(session, ca);
      socket = client;
      attached = session;
      verifiedUntil = Date.now() + 30000;
      client.on("open", () => {
        if (socket !== client) return;
        for (const topic of topics) client.send(JSON.stringify([5, topic]));
        send("live");
      });
      client.on("message", (raw) => {
        if (socket !== client) return;
        const signal = signalFor(raw.toString());
        if (signal === "reset") invalidate();
        else if (signal === "refresh") {
          clearTimeout(refresh);
          refresh = setTimeout(() => send("refresh"), 90);
        }
      });
      client.on("error", () => client.terminate());
      client.on("close", () => {
        if (socket !== client) return;
        socket = undefined;
        attached = undefined;
        matches = matchIndex();
        retryAt = Date.now() + 3500;
        send("fallback");
        send("refresh");
      });
    } catch {
      retryAt = Date.now() + 5000;
    }
    return session;
  }

  function subscribe(notify: (event: ClientSignal) => void) {
    listeners.add(notify);
    notify(socket?.readyState === WebSocket.OPEN ? "live" : "fallback");
    notify("refresh");
    return () => {
      listeners.delete(notify);
      if (!listeners.size) detach();
    };
  }
  function watch(res: ServerResponse) {
    if (listeners.size >= 4) {
      res.writeHead(429).end();
      return;
    }
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store, no-transform");
    const unsubscribe = subscribe((message) => {
      if (!res.destroyed && !res.writableEnded) res.write(message + "\n");
    });
    const heartbeat = setInterval(() => {
      if (!res.destroyed) res.write("\n");
    }, 10000);
    res.once("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }
  return {
    // Reuse only a currently authenticated local socket. withAccount still
    // verifies the current summoner via HTTPS before and after every request.
    discover: find,
    get matches() {
      return matches;
    },
    assignedLane: (owner: string, game: number) => positions.lane(owner, game),
    read: async () => {
      const current = reader;
      const result = await current();
      if (current === reader) {
        const next = result.state === "connected" ? result.epoch : undefined;
        if (!next) positions.clear();
        if (epoch !== next) matches = matchIndex();
        epoch = next;
      }
      return reader === current ? result : { state: "waiting" as const };
    },
    watch,
    subscribe,
  };
}

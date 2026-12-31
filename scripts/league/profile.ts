import { createHash, randomUUID } from "node:crypto";
import type { Activity, ClientStatus } from "../../domain/identity";
import type { LocalPlayer } from "../../domain/games";
import type { positionBook } from "./positions";
import { currentRanks, preferredRank } from "./rank";
import {
  rankRoute,
  phaseRoute,
  selectionRoute,
  sessionReader,
  readClient,
  riotRoot,
  NoClientSession,
  GamePermissionError,
} from "./client";

// Expose only the minimum signal needed to sync finished games. Some client
// versions don't implement gameflow, so it must never block profile access.
export function activityFromPhase(raw: Buffer | null): Activity | undefined {
  if (!raw) return;
  let phase: unknown;
  try {
    phase = JSON.parse(raw.toString("utf8"));
  } catch {
    return;
  }
  switch (phase) {
    case "InProgress":
    case "Reconnect":
      return "playing";
    case "WaitingForStats":
    case "PreEndOfGame":
    case "EndOfGame":
      return "settling";
    case "None":
    case "Lobby":
    case "Matchmaking":
    case "ReadyCheck":
    case "ChampSelect":
    case "GameStart":
      return "idle";
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 80) : "";
}
function positive(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : null;
}

// No PUUID, account ID, port, client credentials or raw API errors reach the browser.
export function publicProfile(payload: unknown): LocalPlayer | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  const rawName = text(data.gameName) || text(data.displayName);
  const [name, suffix] = rawName.split("#");
  const stable = text(data.puuid) || positive(data.summonerId);
  if (!name?.trim() || !stable || stable === "0") return null;
  return {
    id:
      "local-" +
      createHash("sha256").update(String(stable)).digest("hex").slice(0, 24),
    name: name.trim(),
    tag: text(data.tagLine) || text(suffix),
    level: positive(data.summonerLevel),
    profileIconId: positive(data.profileIconId),
    avatar: null,
  };
}

export function imageUrl(data: Buffer | null) {
  if (!data) return null;
  const type =
    data.subarray(0, 3).toString("hex") === "ffd8ff"
      ? "jpeg"
      : data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        ? "png"
        : null;
  return type
    ? "data:image/" + type + ";base64," + data.toString("base64")
    : null;
}

export function createProfileReader(
  discover = sessionReader(),
  root = riotRoot,
  read = readClient,
  positions?: ReturnType<typeof positionBook>,
) {
  let ca: string | undefined;
  let last:
    | {
        id: string;
        port: number;
        sessionId: string;
        epoch: string;
        ranks?: LocalPlayer["ranks"];
        nextRank: number;
        activity?: Activity;
      }
    | undefined;
  let icon: { id: number; url: string } | undefined;
  async function load(): Promise<ClientStatus> {
    try {
      const session = await discover();
      if (!session) return { state: "offline" };
      if (session === "multiple") return { state: "multiple" };
      try {
        ca ??= await root();
      } catch {
        return { state: "certificate" };
      }
      const [data, phase] = await Promise.all([
        read(session, ca, "/lol-summoner/v1/current-summoner"),
        read(session, ca, phaseRoute).catch(() => null),
      ]);
      const info = data && JSON.parse(data.toString("utf8"));
      const player = publicProfile(info);
      if (!player) return { state: "waiting" };
      const id = player.profileIconId;
      // Icon and ranked data are independent. Start the icon request now
      // so an optional asset never adds a second sequential round-trip.
      const avatar =
        id !== null && icon?.id !== id
          ? read(
              session,
              ca,
              `/lol-game-data/assets/v1/profile-icons/${id}.jpg`,
            ).catch(() => null)
          : undefined;
      const sessionId = createHash("sha256")
        .update(session.password)
        .digest("hex");
      if (
        !last ||
        last.id !== player.id ||
        last.port !== session.port ||
        last.sessionId !== sessionId
      ) {
        last = {
          id: player.id,
          port: session.port,
          sessionId,
          epoch: randomUUID(),
          nextRank: 0,
        };
      }
      const activity = activityFromPhase(phase);
      if (positions) {
        positions.begin(player.id, last.epoch);
        if (phase?.toString("utf8").trim() === '"ChampSelect"') {
          const raw = await read(session, ca, selectionRoute).catch(() => null);
          positions.record(player.id, last.epoch, raw);
        }
      }
      if (
        Date.now() >= last.nextRank ||
        (activity === "idle" &&
          (last.activity === "playing" || last.activity === "settling"))
      ) {
        const raw = await read(session, ca, rankRoute).catch(() => null);
        last.ranks = currentRanks(raw, info.puuid);
        last.nextRank =
          Date.now() + (last.ranks === undefined ? 30000 : 300000);
      }
      if (id !== null) {
        if (avatar) {
          const url = imageUrl(await avatar);
          icon = url ? { id, url } : undefined;
        }
        player.avatar = icon?.url ?? null;
      }
      last.activity = activity;
      if (last.ranks) {
        player.ranks = last.ranks;
        player.ranked = preferredRank(last.ranks);
      }
      return {
        state: "connected",
        player,
        epoch: last.epoch,
        historyVersion: 2,
        activity,
      };
    } catch (error) {
      if (error instanceof GamePermissionError) return { state: "permissions" };
      if (error instanceof NoClientSession) return { state: "noSession" };
      const code = (error as NodeJS.ErrnoException)?.code || "";
      return {
        state: /CERT|TLS|ISSUER|SELF_SIGNED/.test(code)
          ? "certificate"
          : "unavailable",
      };
    }
  }
  let active: Promise<ClientStatus> | undefined;
  return () =>
    (active ??= load()
      .then((result) => {
        if (result.state !== "connected") last = undefined;
        return result;
      })
      .finally(() => {
        active = undefined;
      }));
}

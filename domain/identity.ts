import type { LocalPlayer, Player } from "./games";

export type Activity = "playing" | "settling" | "idle";
export type ClientStatus =
  | {
      state: "connected";
      player: LocalPlayer;
      epoch: string;
      activity?: Activity;
      historyVersion?: 2;
    }
  | {
      state:
        | "offline"
        | "waiting"
        | "unavailable"
        | "certificate"
        | "multiple"
        | "permissions"
        | "noSession";
    };

export type ClientView = ClientStatus | { state: "checking" | "browser" };
export const watchPath = "/__riftfolio/league/watch";
export const pairPath = "/__riftfolio/league/pair";
export type ClientSignal = "live" | "fallback" | "refresh" | "reset";
export const historyPath = "/__riftfolio/league/history";
export const profilePath = "/__riftfolio/league/profile";

export function splitIdentity(value: string) {
  const [name, ...tail] = value.split(/[#＃]/);
  return {
    name: tail.length ? name.trim() : name,
    number: tail.length ? tail.join("#").trim().normalize("NFKC") : null,
  };
}

export function matchesIdentity(
  player: Pick<Player, "name" | "tag">,
  name: string,
  number: string,
) {
  return (
    player.name.toLowerCase().includes(name.trim().toLowerCase()) &&
    (!number || player.tag.toLowerCase() === number.toLowerCase())
  );
}

import type { LocalPlayer, Player } from "./games";

export type ClientStatus =
  | { state: "connected"; player: LocalPlayer; epoch: string }
  | {
      state: "offline" | "waiting" | "unavailable" | "certificate" | "multiple";
    };

export type ClientView = ClientStatus | { state: "checking" | "browser" };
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
    (!number || (/^[0-9]+$/.test(number) && player.tag === number))
  );
}

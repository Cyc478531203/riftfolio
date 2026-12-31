import type { Role } from "./champions";

// Only the selected player's summary may cross a data source boundary.
export interface RecentMatch {
  started: number;
  seconds: number;
  queue: number;
  champion: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  // Optional, for the current summoner only.
  lane?: Role;
  items?: number[];
  keystone?: number;
}

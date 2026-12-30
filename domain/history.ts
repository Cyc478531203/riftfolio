// Only the signed-in player's summary may cross the loopback boundary.
export interface RecentMatch {
  started: number;
  seconds: number;
  queue: number;
  champion: number;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
}

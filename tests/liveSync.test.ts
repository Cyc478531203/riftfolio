import test from "node:test";
import assert from "node:assert/strict";
import { ClientElevatedPermsError, ClientNotFoundError } from "league-connect";
import {
  initialSession,
  matchSession,
  nextHistoryDelay,
  type MatchSession,
} from "../domain/matchSession";
import type { Activity } from "../domain/identity";
import {
  activityFromPhase,
  createProfileReader,
  publicProfile,
} from "../scripts/league/profile";
import { phaseRoute, readClient, sdkSession } from "../scripts/league/client";

const account = { puuid: "fake-id", gameName: "测试", tagLine: "00123" };
const player = publicProfile(account)!;
function poll(state: MatchSession, activity?: Activity, epoch = "first") {
  return matchSession(state, {
    type: "client",
    client: { state: "connected", player, epoch, activity },
  });
}
function loaded(state: MatchSession, started: number) {
  return matchSession(state, {
    type: "loaded",
    revision: state.revision,
    games: started
      ? [
          {
            started,
            queue: 420,
            champion: 22,
            win: true,
            kills: 1,
            deaths: 0,
            assists: 2,
            seconds: 1200,
          },
        ]
      : [],
    now: started + 2000,
  });
}
const ready = loaded(poll(initialSession, "idle"), 1000);
const playing = poll(ready, "playing");
const settling = poll(playing, "settling");

test("post-game refresh is immediate, then waits for the new game, not just a 200 response", () => {
  assert.equal(nextHistoryDelay(ready), 120000);
  assert.equal(nextHistoryDelay(playing), null);
  assert.equal(settling.revision, playing.revision + 1);
  assert.equal(settling.status, "loading");
  assert.equal(nextHistoryDelay(settling), null);
  assert.equal(matchSession(settling, { type: "refresh" }), settling);
  const waiting = loaded(settling, 1000);
  assert.equal(nextHistoryDelay(waiting), 5000);
  const lobby = poll(waiting, "idle");
  assert.equal(lobby.revision, settling.revision);
  const checking = matchSession(lobby, { type: "refresh" });
  const done = loaded(checking, 4000);
  assert.equal(done.snapshot?.games[0]?.started, 4000);
  assert.equal(done.postGame, undefined);
  assert.equal(nextHistoryDelay(done), 120000);
  assert.equal(poll(playing, "idle").status, "loading");
  assert.equal(poll(loaded(settling, 4000), "settling").postGame, undefined);
});

test("delayed, empty and failed reads never erase an earlier result and stop rapid retries", () => {
  let state = loaded(settling, 0);
  assert.equal(state.snapshot, ready.snapshot);
  for (const delay of [5000, 10000, 20000, 30000]) {
    assert.equal(nextHistoryDelay(state), delay);
    const pending = matchSession(state, { type: "refresh" });
    state =
      delay === 10000
        ? matchSession(pending, { type: "failed", revision: pending.revision })
        : loaded(pending, 900);
    assert.equal(state.snapshot, ready.snapshot);
  }
  assert.equal(state.postGame, undefined);
  assert.equal(nextHistoryDelay(state), 120000);
  const cold = matchSession(poll(initialSession), {
    type: "failed",
    revision: 1,
  });
  assert.equal(nextHistoryDelay(cold), 30000);
  assert.equal(
    nextHistoryDelay(loaded(poll(initialSession, "settling"), 1000)),
    5000,
  );
});

test("leaving or changing the login cancels retries and rejects previous responses", () => {
  const out = matchSession(settling, {
    type: "client",
    client: { state: "offline" },
  });
  assert.equal(nextHistoryDelay(out), null);
  assert.equal(out.postGame, undefined);
  assert.equal(out.snapshot, ready.snapshot);
  const login = poll(out, "idle", "next");
  assert.equal(login.postGame, undefined);
  assert.equal(login.snapshot, undefined);
  assert.equal(
    matchSession(login, {
      type: "loaded",
      revision: settling.revision,
      now: 5,
      games: [],
    }),
    login,
  );
  assert.equal(matchSession(out, { type: "exit" }).snapshot, undefined);
});

test("only a coarse phase reaches the browser and an unsupported phase route does not block login", async () => {
  for (const phase of ["InProgress", "Reconnect"])
    assert.equal(
      activityFromPhase(Buffer.from(JSON.stringify(phase))),
      "playing",
    );
  for (const phase of ["WaitingForStats", "PreEndOfGame", "EndOfGame"])
    assert.equal(
      activityFromPhase(Buffer.from(JSON.stringify(phase))),
      "settling",
    );
  assert.equal(activityFromPhase(Buffer.from('"Lobby"')), "idle");
  for (const raw of [null, Buffer.from("garbage"), Buffer.from('"Unknown"')])
    assert.equal(activityFromPhase(raw), undefined);
  const reader = createProfileReader(
    async () => ({ port: 55443, password: "fixture" }),
    async () => "fixture",
    async (_s, _root, route) => {
      if (route === phaseRoute) throw new Error("unsupported");
      return Buffer.from(JSON.stringify(account));
    },
  );
  const result = await reader();
  assert.equal(result.state, "connected");
  assert.equal(nextHistoryDelay(loaded(poll(initialSession), 1000)), 120000);
  assert.throws(() =>
    readClient(
      { port: 55443, password: "fixture" },
      "",
      (phaseRoute + "?other") as typeof phaseRoute,
    ),
  );
});

test("SDK permissions and a missing session are distinct from being offline", async () => {
  for (const [error, expected] of [
    [new ClientElevatedPermsError(), "permissions"],
    [new ClientNotFoundError(), "noSession"],
  ] as const) {
    const read = createProfileReader(async () =>
      sdkSession(async () => {
        throw error;
      }),
    );
    assert.deepEqual(await read(), { state: expected });
  }
  const session = await sdkSession(async (options) => {
    assert.equal(options?.unsafe, false);
    return { port: 55443, pid: 12345, password: "fixture" };
  });
  assert.deepEqual(session, { port: 55443, password: "fixture" });
});

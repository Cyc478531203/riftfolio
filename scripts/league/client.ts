import { execFile } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { get } from "node:https";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  authenticate,
  ClientElevatedPermsError,
  ClientNotFoundError,
} from "league-connect";

const execute = promisify(execFile);
const riotCertificate =
  "https://static.developer.riotgames.com/docs/lol/riotgames.pem";
const fingerprint =
  "CA:8C:9D:32:5B:4C:DC:46:4C:6C:94:A5:85:C8:5E:91:EC:23:D4:0B:A5:BF:3A:E2:82:2B:95:1A:4A:50:4E:A3";

function checkRoot(data: string) {
  const root = new X509Certificate(data);
  if (root.fingerprint256 !== fingerprint) throw Error("Unrecognized Riot CA");
  // Use only the verified certificate, even if a cache file contains extra PEMs.
  return root.toString();
}

export async function riotRoot() {
  const dir = join(process.cwd(), ".sites-runtime");
  const file = join(dir, "riotgames.pem");
  try {
    return checkRoot(await readFile(file, "utf8"));
  } catch {
    const res = await fetch(riotCertificate, {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!res.ok) throw Error("Riot CA unavailable");
    const pem = checkRoot(await res.text());
    await mkdir(dir, { recursive: true });
    await writeFile(file, pem);
    return pem;
  }
}

export type Session = { port: number; password: string };
export function parseSession(value: string): Session | null {
  const parts = value.trim().split(":");
  if (parts.length !== 5) return null;
  const [name, pid, port, password, protocol] = parts;
  if (
    !/^LeagueClient(?:Ux)?$/i.test(name) ||
    !/^\d+$/.test(pid) ||
    !/^\d{1,5}$/.test(port) ||
    +port < 1024 ||
    +port > 65535 ||
    protocol !== "https" ||
    !/^[\x21-\x7E]{1,256}$/.test(password)
  )
    return null;
  return { port: Number(port), password };
}

// WeGame can run the client with an unreadable executable path. Only consult
// registered game directories while a League client is actually running.
const discoverWindows = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$clients = @(Get-Process -Name LeagueClient,LeagueClientUx -ErrorAction SilentlyContinue)
if (!$clients.Count) { exit 0 }
if (@($clients | Where-Object { $_.ProcessName -eq 'LeagueClientUx' }).Count -gt 1) { exit 3 }
$dirs = @($clients | Where-Object { $_.Path } | ForEach-Object { [IO.Path]::GetDirectoryName($_.Path) })
if (!$dirs.Count) {
  foreach ($base in @('HKLM:\SOFTWARE\WOW6432Node', 'HKLM:\SOFTWARE', 'HKCU:\SOFTWARE')) {
    foreach ($game in @('英雄联盟','League of Legends')) {
      $key = "$base\Microsoft\Windows\CurrentVersion\Uninstall\$game"
      $entry = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
      foreach ($root in @($entry.InstallLocation,$entry.InstallSource)) {
        if (!$root -or $root -notmatch '^[a-zA-Z]:\\') { continue }
        foreach ($dir in @($root, (Join-Path $root 'LeagueClient'))) {
          if (Test-Path -LiteralPath (Join-Path $dir 'LeagueClient.exe') -PathType Leaf) { $dirs += $dir }
        }
      }
    }
  }
}
if (!$dirs.Count) { exit 2 }
$dirs | Select-Object -Unique
exit 0`;

async function clientDirectories(): Promise<string[] | "multiple"> {
  if (process.env.RIFTFOLIO_LEAGUE_DIR)
    return [process.env.RIFTFOLIO_LEAGUE_DIR];
  if (process.platform !== "win32") return [];
  const found = await execute(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", discoverWindows],
    { windowsHide: true, timeout: 3500, encoding: "utf8" },
  ).catch((error: unknown) => {
    if ((error as { code?: number }).code === 3) return "multiple" as const;
    throw error;
  });
  if (found === "multiple") return found;
  return found.stdout
    .split(/\r?\n/)
    .map((dir) => dir.trim())
    .filter(Boolean);
}

export class NoClientSession extends Error {}
export class GamePermissionError extends Error {}

// Some Windows clients leave an empty lockfile. Use the SDK with normal OS
// permissions. Only the existing pinned, read-only transport makes requests.
export async function sdkSession(connect = authenticate): Promise<Session> {
  try {
    const { port, password } = await connect({
      awaitConnection: false,
      unsafe: false,
    });
    if (
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      typeof password !== "string" ||
      !password
    )
      throw new NoClientSession();
    return { port, password };
  } catch (error) {
    if (error instanceof ClientElevatedPermsError)
      throw new GamePermissionError();
    if (error instanceof ClientNotFoundError) throw new NoClientSession();
    throw error;
  }
}

export function sessionReader(preload = false, scan = clientDirectories) {
  // Overlap directory discovery with browser launch. Do not open lockfiles,
  // connect to the client or load a profile until the first paired request.
  const warmUntil = Date.now() + 5000;
  let initial = preload ? scan().catch(() => undefined) : undefined;
  // Re-read lockfiles on every poll. Rediscover install paths periodically.
  let dirs: string[] = [];
  let expires = 0;
  return async () => {
    if (Date.now() >= expires) {
      const pending = initial;
      initial = undefined;
      const found =
        (Date.now() < warmUntil ? await pending : undefined) ?? (await scan());
      if (found === "multiple") return found;
      dirs = found;
      expires = Date.now() + (dirs.length ? 30000 : 5000);
    }
    const sessions = new Map<number, Session>();
    let empty = false;
    for (const dir of dirs) {
      try {
        const value = await readFile(join(dir, "lockfile"), "utf8");
        if (!value.trim()) {
          empty = true;
          continue;
        }
        const session = parseSession(value);
        if (!session) throw Error("Invalid session");
        sessions.set(session.port, session);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
    }
    if (sessions.size > 1) return "multiple" as const;
    if (!sessions.size && empty) {
      if (process.platform === "win32" && dirs.length === 1) {
        try {
          return await sdkSession();
        } catch (error) {
          if (error instanceof NoClientSession) expires = 0;
          throw error;
        }
      }
      throw new NoClientSession();
    }
    return sessions.values().next().value ?? null;
  };
}

export const rankRoute = "/lol-ranked/v1/current-ranked-stats";
export const selectionRoute = "/lol-champ-select/v1/session";
export const phaseRoute = "/lol-gameflow/v1/gameflow-phase";
export const historyRoute =
  "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=20";

export type ClientRoute =
  | "/entitlements/v1/token"
  | `/lol-ranked/v1/ranked-stats/${string}`
  | typeof rankRoute
  | typeof selectionRoute
  | typeof phaseRoute
  | typeof historyRoute
  | `/lol-summoner/v1/alias/lookup?gameName=${string}&tagLine=${string}`
  | `/lol-summoner/v1/summoners-by-puuid-cached/${string}`
  | `/lol-summoner/v2/summoners/puuid/${string}`
  | `/lol-match-history/v1/products/lol/${string}/matches?begIndex=${number}&endIndex=${number}`
  | `/lol-match-history/v1/games/${number}`
  | "/lol-summoner/v1/current-summoner"
  | `/lol-game-data/assets/v1/profile-icons/${number}.jpg`;
export function readClient(
  session: Session,
  ca: string,
  path: ClientRoute,
): Promise<Buffer | null> {
  // Only these fixed GET routes can be called. Don't forward request headers or redirects.
  if (
    path !== "/lol-summoner/v1/current-summoner" &&
    path !== "/entitlements/v1/token" &&
    path !== rankRoute &&
    !/^\/lol-ranked\/v1\/ranked-stats\/[a-zA-Z0-9_-]{20,128}$/.test(path) &&
    path !== selectionRoute &&
    path !== phaseRoute &&
    path !== historyRoute &&
    !/^\/lol-summoner\/v1\/alias\/lookup\?gameName=(?:[a-zA-Z0-9]|%[a-fA-F0-9]{2}){1,96}&tagLine=[a-zA-Z0-9]{1,5}$/.test(
      path,
    ) &&
    !/^\/lol-summoner\/v1\/summoners-by-puuid-cached\/[a-zA-Z0-9_-]{20,128}$/.test(
      path,
    ) &&
    !/^\/lol-summoner\/v2\/summoners\/puuid\/[a-zA-Z0-9_-]{20,128}$/.test(
      path,
    ) &&
    !/^\/lol-match-history\/v1\/games\/[1-9]\d{0,15}$/.test(path) &&
    !/^\/lol-match-history\/v1\/products\/lol\/(?:current-summoner|[a-zA-Z0-9_-]{20,128})\/matches\?begIndex=(?:0&endIndex=20|20&endIndex=40|40&endIndex=60|60&endIndex=80|80&endIndex=100)$/.test(
      path,
    ) &&
    !/^\/lol-game-data\/assets\/v1\/profile-icons\/\d+\.jpg$/.test(path)
  )
    throw Error("Unexpected route");
  return new Promise((resolve, reject) => {
    const req = get(
      {
        hostname: "127.0.0.1",
        port: session.port,
        path,
        ca,
        auth: "riot:" + session.password,
        agent: false,
        rejectUnauthorized: true,
        signal: AbortSignal.timeout(
          path.startsWith("/lol-match-history/") ? 4800 : 2300,
        ),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          if (
            res.statusCode === 404 ||
            res.statusCode === 204 ||
            res.statusCode === 503
          )
            resolve(null);
          else reject(Error("Client unavailable"));
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (
            size >
            (path.startsWith("/lol-match-history/")
              ? 2 * 1024 * 1024
              : 512 * 1024)
          )
            res.destroy(Error("Response too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
  });
}

import { execFile } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { get } from "node:https";
import { join } from "node:path";
import { promisify } from "node:util";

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

// Resolve the executable directory only. No process command lines or memory.
async function clientDirectories(): Promise<string[]> {
  if (process.env.RIFTFOLIO_LEAGUE_DIR)
    return [process.env.RIFTFOLIO_LEAGUE_DIR];
  if (process.platform !== "win32") return [];
  const { stdout } = await execute(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process -Name LeagueClient,LeagueClientUx -ErrorAction SilentlyContinue | Where-Object { $_.Path } | ForEach-Object { [IO.Path]::GetDirectoryName($_.Path) } | Select-Object -Unique; exit 0",
    ],
    { windowsHide: true, timeout: 3500, encoding: "utf8" },
  );
  return stdout
    .split(/\r?\n/)
    .map((dir) => dir.trim())
    .filter(Boolean);
}

export function sessionReader() {
  // Re-read lockfiles on every poll. Rediscover install paths periodically.
  let dirs: string[] = [];
  let expires = 0;
  return async () => {
    if (Date.now() >= expires) {
      dirs = await clientDirectories();
      expires = Date.now() + (dirs.length ? 30000 : 5000);
    }
    const sessions = new Map<number, Session>();
    for (const dir of dirs) {
      try {
        const value = await readFile(join(dir, "lockfile"), "utf8");
        const session = parseSession(value);
        if (!session) throw Error("Invalid session");
        sessions.set(session.port, session);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
    }
    if (sessions.size > 1) return "multiple" as const;
    return sessions.values().next().value ?? null;
  };
}

export const historyRoute =
  "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=20";

export type ClientRoute =
  | typeof historyRoute
  | `/lol-summoner/v1/alias/lookup?gameName=${string}&tagLine=${string}`
  | `/lol-summoner/v1/summoners-by-puuid-cached/${string}`
  | `/lol-match-history/v1/products/lol/${string}/matches?begIndex=0&endIndex=20`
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
    path !== historyRoute &&
    !/^\/lol-summoner\/v1\/alias\/lookup\?gameName=(?:[a-zA-Z0-9]|%[a-fA-F0-9]{2}){1,96}&tagLine=[a-zA-Z0-9]{1,5}$/.test(
      path,
    ) &&
    !/^\/lol-summoner\/v1\/summoners-by-puuid-cached\/[a-zA-Z0-9_-]{20,128}$/.test(
      path,
    ) &&
    !/^\/lol-match-history\/v1\/products\/lol\/[a-zA-Z0-9_-]{20,128}\/matches\?begIndex=0&endIndex=20$/.test(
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
        signal: AbortSignal.timeout(2300),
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
          if (size > 512 * 1024) res.destroy(Error("Response too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
  });
}

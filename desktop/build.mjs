import { build } from "esbuild";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const assetsOnly = process.argv.includes("--assets-only");
if (!assetsOnly && (process.platform !== "win32" || process.arch !== "x64")) {
  throw Error(
    "Use Windows with x64 Node.js to package Riftfolio, or pass --assets-only.",
  );
}
const out = "outputs/windows";
mkdirSync(out + "/runtime", { recursive: true });
mkdirSync(out + "/ui", { recursive: true });
await build({
  entryPoints: ["desktop/main.tsx"],
  outfile: out + "/ui/app.js",
  bundle: true,
  minify: true,
  charset: "utf8",
  jsx: "automatic",
  external: ["/rift.webp"],
  define: {
    "process.env.NODE_ENV": '"production"',
    __RIFT_STANDALONE__: "true",
    __RIFT_DESKTOP__: "true",
    __LOCAL_LEAGUE__: "false",
  },
});
await build({
  entryPoints: ["desktop/worker.ts"],
  outfile: out + "/runtime/reader.cjs",
  platform: "node",
  format: "cjs",
  target: "node22",
  bundle: true,
  external: ["bufferutil", "utf-8-validate"],
});
copyFileSync("desktop/index.html", out + "/ui/index.html");
for (const name of ["rift.webp", "favicon.svg"])
  copyFileSync("public/" + name, out + "/ui/" + name);
if (!assetsOnly) {
  copyFileSync(process.execPath, out + "/runtime/node.exe");
  if (existsSync(".sites-runtime/riotgames.pem")) {
    mkdirSync(out + "/runtime/.sites-runtime", { recursive: true });
    copyFileSync(
      ".sites-runtime/riotgames.pem",
      out + "/runtime/.sites-runtime/riotgames.pem",
    );
  }
  execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-File", "desktop/package.ps1"],
    { stdio: "inherit" },
  );
  console.log("Built outputs/windows/Riftfolio.exe");
}

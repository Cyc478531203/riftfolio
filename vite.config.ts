import vinext from "vinext";
import { runtimeLogPlugin } from "./scripts/logs/local";
import { leaguePlugin } from "./scripts/league/plugin";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { readExecutionProfile } from "./scripts/execution-profile.mjs";
import { configureToolEnvironment } from "./scripts/tool-environment.mjs";
import { sites } from "./scripts/vite/sites-vite-plugin";
import { connectorPreview } from "./scripts/vite/connector-preview-plugin.mjs";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const standalone = process.env.RIFTFOLIO_STANDALONE === "1";
const { d1, r2 } = standalone ? { d1: "DB", r2: null } : hostingConfig;
const d1Id = standalone ? process.env.RIFTFOLIO_D1_ID : undefined;
if (d1Id && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(d1Id))
  throw Error("Invalid RIFTFOLIO_D1_ID");

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";
const managedLinux = readExecutionProfile() === "managed-linux";

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          ...(standalone ? { migrations_dir: "../../drizzle" } : {}),
          database_name: standalone ? "riftfolio-db" : "site-creator-d1",
          database_id: d1Id || SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async ({ command }) => {
  configureToolEnvironment(process.cwd());
  const league =
    command === "serve" &&
    !managedLinux &&
    process.env.RIFTFOLIO_LOCAL_LEAGUE === "1";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    define: {
      __RIFT_DESKTOP__: "false",
      __LOCAL_LEAGUE__: JSON.stringify(league),
      __RIFT_STANDALONE__: JSON.stringify(standalone),
    },
    server: {
      // Vite compiles the deny list before configResolved. Retain its defaults.
      fs: {
        deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/logs/**"],
      },
      watch: {
        ignored: ["**/logs/**"],
        ...(isCodexSeatbeltSandbox
          ? { useFsEvents: false, usePolling: true }
          : {}),
      },
      ...(league ? { host: "127.0.0.1", strictPort: true, cors: false } : {}),
      ...(managedLinux
        ? { host: "0.0.0.0", allowedHosts: ["terminal.local"] }
        : {}),
    },
    plugins: [
      runtimeLogPlugin(),
      league && leaguePlugin(),
      vinext(),
      !standalone && sites({ mockAuth: !managedLinux }),
      !standalone && connectorPreview(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        config: {
          ...localBindingConfig,
          ...(standalone
            ? {
                name: "riftfolio",
                observability: {
                  enabled: true,
                  logs: {
                    enabled: true,
                    invocation_logs: false,
                    persist: true,
                    head_sampling_rate: 1,
                  },
                  traces: { enabled: false },
                },
              }
            : {}),
          ...(command === "serve"
            ? {
                services: [
                  {
                    binding: "CONNECTORS",
                    service: "sites-connector-preview",
                    entrypoint: "ConnectorPreview",
                  },
                ],
              }
            : {}),
        },
        ...(command === "serve"
          ? {
              auxiliaryWorkers: [
                {
                  config: {
                    name: "sites-connector-preview",
                    main: "./scripts/connector-preview/worker.mjs",
                    compatibility_date: "2026-05-15",
                  },
                },
              ],
            }
          : {}),
      }),
    ],
  };
});

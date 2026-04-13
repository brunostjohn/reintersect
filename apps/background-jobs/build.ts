import { execSync } from "node:child_process";
import { sentryBunPlugin } from "@reintersect/bun-plugin-sentry";
import { bunPluginPino } from "bun-plugin-pino";

const commitHash =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  execSync("git rev-parse --short HEAD").toString().replace("\n", "");

await Bun.build({
  outdir: "app-dist",
  sourcemap: "external",
  minify: true,
  entrypoints: ["./src/index.ts"],
  target: "bun",
  external: ["@axiomhq/pino", "ioredis", "pino", "postgres"],
  plugins: [
    bunPluginPino({ transports: ["@axiomhq/pino"] }),
    sentryBunPlugin({
      project: "background-tasks",
      org: "reintersect",
      telemetry: false,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      sourcemaps: { disable: true }, // Debug ID injection handled by sentry-cli (renderChunk hook unsupported in Bun)
      release: {
        name: commitHash,
        inject: true,
      },
    }),
  ],
  define: {
    COMMIT_SHORT_SHA: `"${commitHash}"`,
  },
});

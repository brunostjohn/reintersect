import { execSync } from "node:child_process";
import { bunPluginPino } from "bun-plugin-pino";
import { sentryBunPlugin } from "./sentryPlugin";

const commitHash =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  execSync("git rev-parse --short HEAD").toString().replace("\n", "");

await Bun.build({
  outdir: "dist/server",
  sourcemap: "linked",
  minify: true,
  entrypoints: ["./src/index.ts"],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  external: ["@axiomhq/pino", "ioredis", "pino", "postgres"],
  //   compile: {
  //     target: "bun-linux-arm64",
  //     outfile: "server",
  //   },
  plugins: [
    bunPluginPino({ transports: ["@axiomhq/pino"] }),
    sentryBunPlugin({
      project: "backend",
      org: "reintersect",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      telemetry: false,
      release: {
        name: commitHash,
        inject: true,
      },
    }),
  ],
});

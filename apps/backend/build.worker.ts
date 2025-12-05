import { bunPluginPino } from "bun-plugin-pino";
import { sentryBunPlugin } from "./sentryPlugin";
import { execSync } from "node:child_process";

const commitHash = execSync("git rev-parse --short HEAD").toString().replace("\n", "");

await Bun.build({
  outdir: "dist/worker",
  sourcemap: true,
  minify: true,
  entrypoints: ["./src/worker/index.ts"],
  minifyWhitespace: true,
  minifySyntax: true,
  target: "bun",
  external: ["@axiomhq/pino", "ioredis", "pino", "postgres"],
  plugins: [
    bunPluginPino({ transports: ["@axiomhq/pino"] }),
    sentryBunPlugin({
      project: "background-tasks",
      org: "reintersect",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: {
        name: commitHash,
        inject: true,
      },
      sourcemaps: {
        filesToDeleteAfterUpload: ["dist/worker/*.js.map"],
      },
    }),
  ],
});

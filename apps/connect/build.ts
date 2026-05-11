import { execSync } from "node:child_process";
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
  external: ["@axiomhq/pino", "ioredis", "pino"],
  plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] })],
  define: {
    COMMIT_SHORT_SHA: `"${commitHash}"`,
  },
});

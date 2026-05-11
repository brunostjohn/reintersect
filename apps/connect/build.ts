import { execSync } from "node:child_process";

const commitHash =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  execSync("git rev-parse --short HEAD").toString().replace("\n", "");

await Bun.build({
  outdir: "app-dist",
  sourcemap: "external",
  minify: true,
  entrypoints: ["./src/index.ts"],
  target: "bun",
  define: {
    COMMIT_SHORT_SHA: `"${commitHash}"`,
  },
});

import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { bunPluginPino } from "bun-plugin-pino";

const commitHash =
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  execSync("git rev-parse --short HEAD").toString().replace("\n", "");

const targets = [
  { arch: "amd64", target: "bun-linux-x64-musl" },
  { arch: "arm64", target: "bun-linux-arm64-musl" },
] as const;

rmSync("app-dist", { force: true, recursive: true });

for (const { arch, target } of targets) {
  const result = await Bun.build({
    sourcemap: "linked",
    minify: true,
    entrypoints: ["./src/index.ts"],
    target: "bun",
    compile: {
      outfile: `app-dist/linux-${arch}/background-jobs`,
      target,
    },
    bytecode: true,
    plugins: [bunPluginPino({ transports: ["@axiomhq/pino"] })],
    define: {
      COMMIT_SHORT_SHA: `"${commitHash}"`,
    },
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }

    process.exit(1);
  }
}

import { spawnSync } from "node:child_process";
import { basename } from "node:path";

const heap = process.env.BUILD_NODE_HEAP_MB;
if (heap !== undefined && !(/^[1-9]\d*$/.test(heap) && Number.isSafeInteger(Number(heap)))) {
  throw new Error("BUILD_NODE_HEAP_MB must be a positive integer in MiB.");
}

// biome-ignore lint/suspicious/noUndeclaredEnvVars: The package manager injects this after Turbo starts the task.
const packageManager = process.env.npm_execpath;
if (!packageManager) throw new Error("Run builds through the package manager.");

const separator = basename(packageManager) === "npm-cli.js" ? ["--"] : [];

const result = spawnSync(
  process.execPath,
  [packageManager, "run", "build:task", ...separator, ...process.argv.slice(2)],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ...(heap === undefined
        ? {}
        : {
            NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --max-old-space-size=${heap}`.trim(),
          }),
    },
  },
);

if (result.error) throw result.error;
if (result.signal) process.kill(process.pid, result.signal);
else process.exitCode = result.status ?? 1;

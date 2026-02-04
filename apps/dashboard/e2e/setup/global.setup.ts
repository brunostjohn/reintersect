import type { FullConfig } from "@playwright/test";
import { promisify } from "node:util";
import { exec, spawn } from "node:child_process";
import { resolve } from "node:path";
import { cwd } from "node:process";

const execAsync = promisify(exec);

const addEnv = (command: string, env: Record<string, string>) => {
  return (
    Object.entries(env)
      .map(([key, value]) => `${key}=${value}`)
      .join(" ") +
    " " +
    command
  );
};

const resetAndSeedDatabase = async () => {
  await execAsync(
    addEnv("prisma db push --accept-data-loss --force-reset", {
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5437/postgres",
      IN_PLAYWRIGHT: "true",
    }),
    {
      cwd: resolve(cwd(), "../../packages/database"),
    },
  );
  await execAsync(
    addEnv("prisma db seed", {
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5437/postgres",
      IN_PLAYWRIGHT: "true",
    }),
    {
      cwd: resolve(cwd(), "../../packages/database"),
    },
  );
};

const startZeroCache = async () => {
  const _zeroCache = spawn(
    "/bin/sh",
    [
      "-c",
      addEnv("pnpm exec zero-cache-dev", {
        ZERO_UPSTREAM_DB: "postgresql://postgres:postgres@localhost:5437/postgres",
        ZERO_QUERY_FORWARD_COOKIES: "true",
        ZERO_MUTATE_FORWARD_COOKIES: "true",
        ZERO_QUERY_URL: "http://localhost:3007/zero/queries",
        ZERO_MUTATE_URL: "http://localhost:3007/zero/push",
        ZERO_REPLICA_FILE: "/tmp/e2e-test-sync-replica.db",
        ZERO_PORT: "4747",
      }),
    ],
    {
      cwd: resolve(cwd(), "../backend"),
      detached: true,
    },
  );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForZeroStatus = async () => {
  try {
    const response = await fetch("http://localhost:4747/");
    if (!response.ok) {
      console.warn("Zero cache is not ready, retrying in 1s...");
      await sleep(1000);
      return waitForZeroStatus();
    }
    return response.ok;
  } catch {
    console.warn("Zero cache is not ready, retrying in 1s...");
    await sleep(1000);
    return waitForZeroStatus();
  }
};

async function globalSetup(_config: FullConfig) {
  await resetAndSeedDatabase();
  await startZeroCache();
  await waitForZeroStatus();
}

export default globalSetup;

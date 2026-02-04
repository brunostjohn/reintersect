import type { FullConfig } from "@playwright/test";
import { exec } from "child_process";
import { promisify } from "util";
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

const killZeroCache = async () => {
  try {
    const { stdout: port } = await execAsync("lsof -i :4747 -t");
    await execAsync(`kill -9 ${port}`);
  } catch {
    console.warn("Zero cache is not running, skipping...");
  }
};

async function globalTeardown(_config: FullConfig) {
  await killZeroCache();
  await execAsync("rm -f /tmp/e2e-test-sync-replica.db*");
  await execAsync(
    addEnv("pnpm exec zero-out", {
      ZERO_UPSTREAM_DB: "postgresql://postgres:postgres@localhost:5437/postgres",
      ZERO_QUERY_FORWARD_COOKIES: "true",
      ZERO_MUTATE_FORWARD_COOKIES: "true",
      ZERO_QUERY_URL: "http://localhost:3007/zero/queries",
      ZERO_MUTATE_URL: "http://localhost:3007/zero/push",
      ZERO_REPLICA_FILE: "/tmp/e2e-test-sync-replica.db",
      ZERO_PORT: "4747",
    }),
    {
      cwd: resolve(cwd(), "../backend"),
    },
  );
}

export default globalTeardown;

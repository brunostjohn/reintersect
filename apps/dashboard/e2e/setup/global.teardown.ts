import type { FullConfig } from "@playwright/test";
import { exec } from "node:child_process";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const addEnv = (command: string, env: Record<string, string>) =>
  Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ") +
  " " +
  command;

async function globalTeardown(_config: FullConfig) {
  try {
    console.log("TEARDOWN: Starting global teardown...");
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
        cwd: resolve(cwd(), "../../packages/database"),
      },
    );
    console.log("TEARDOWN: Global teardown succeeded");
  } catch (error) {
    console.error("TEARDOWN: Global teardown failed:", error);
    throw error;
  } finally {
    console.log("TEARDOWN: Global teardown completed");
  }
}

export default globalTeardown;

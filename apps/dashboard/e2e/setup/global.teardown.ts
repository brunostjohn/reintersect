import type { FullConfig } from "@playwright/test";
import { exec } from "node:child_process";
import { resolve } from "node:path";
import { cwd } from "node:process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const ZERO_PORT = "4747";
const ZERO_URL = `http://localhost:${ZERO_PORT}`;

const addEnv = (command: string, env: Record<string, string>) =>
  Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ") +
  " " +
  command;

/**
 * Hit /keepalive once to initiate graceful shutdown of the view-syncer,
 * then poll / until zero-cache stops responding to indicate clean shutdown.
 */
async function shutdownZero() {
  try {
    await fetch(`${ZERO_URL}/keepalive`, { signal: AbortSignal.timeout(5000) });
  } catch {
    return;
  }

  const maxAttempts = 60;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await fetch(`${ZERO_URL}/`, { signal: AbortSignal.timeout(5000) });
      await new Promise((resolve) => setTimeout(resolve, 1000));
    } catch {
      return;
    }
  }
  console.warn("TEARDOWN: Zero cache did not shut down within 60s");
}

async function globalTeardown(_config: FullConfig) {
  try {
    console.log("TEARDOWN: Starting global teardown...");
    console.log("TEARDOWN: Waiting for zero cache to shut down...");
    await shutdownZero();
    console.log("TEARDOWN: Zero cache shut down");
    await execAsync("rm -f /tmp/e2e-test-sync-replica.db*");
    await execAsync(
      addEnv("pnpm exec zero-out", {
        ZERO_UPSTREAM_DB: "postgresql://postgres:postgres@localhost:5437/postgres",
        ZERO_QUERY_FORWARD_COOKIES: "true",
        ZERO_MUTATE_FORWARD_COOKIES: "true",
        ZERO_QUERY_URL: "http://localhost:3007/zero/queries",
        ZERO_MUTATE_URL: "http://localhost:3007/zero/push",
        ZERO_REPLICA_FILE: "/tmp/e2e-test-sync-replica.db",
        ZERO_PORT,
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

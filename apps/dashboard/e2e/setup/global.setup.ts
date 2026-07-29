import type { FullConfig } from "@playwright/test";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const addEnv = (command: string, env: Record<string, string>) =>
  Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ") +
  " " +
  command;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForZeroStatus = async () => {
  try {
    const response = await fetch("http://localhost:4747/keepalive");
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
  console.log("SETUP: Starting global setup...");
  try {
    await waitForZeroStatus();
    console.log("SETUP: Global setup succeeded");
  } catch (error) {
    console.error("SETUP: Global setup failed:", error);
    throw error;
  } finally {
    console.log("SETUP: Global setup completed");
  }
}

export default globalSetup;

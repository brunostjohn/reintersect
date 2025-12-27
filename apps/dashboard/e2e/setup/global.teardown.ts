import type { FullConfig } from "@playwright/test";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

async function globalTeardown(_config: FullConfig) {
  const { stdout: port } = await execAsync("lsof -i :4747 -t");
  await execAsync(`kill -9 ${port}`);
  await execAsync("rm -f /tmp/test-sync-replica.db");
}

export default globalTeardown;

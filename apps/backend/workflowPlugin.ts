import { plugin, semver } from "bun";
import { workflowTransformPlugin } from "./workflowTransform";
import { dev } from "@/dev";
import { watch } from "fs";
import { LocalBuilder } from "./workflowBuilder";

// Routes are only supported in Bun 1.2.3+
const REQUIRED_BUN_VERSION = "1.2.3";

const validVersion = semver.satisfies(Bun.version, `>=${REQUIRED_BUN_VERSION}`);

// Verify if the Bun version is supported
if (!validVersion) {
  throw new Error(`@workflow/bun requires Bun version >=${REQUIRED_BUN_VERSION}.`);
}

if (dev && !process.env.REINTERSECT_WORKER) {
  await new LocalBuilder().build();

  const watcher = watch("workflows/", { recursive: true }, async () => {
    await new LocalBuilder().build();
  });
  process.on("beforeExit", () => {
    watcher.close();
  });
}

plugin(workflowTransformPlugin());

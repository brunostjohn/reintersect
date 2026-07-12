import { Meilisearch } from "meilisearch";

const host = process.env.MEILISEARCH_URL;
const apiKey = process.env.MEILISEARCH_MASTER_KEY;

if (process.env.IN_PLAYWRIGHT !== "true") {
  throw new Error("E2E Meilisearch reset requires IN_PLAYWRIGHT=true");
}

if (!(host && apiKey)) {
  throw new Error("MEILISEARCH_URL and MEILISEARCH_MASTER_KEY are required");
}

const { hostname } = new URL(host);
if (!(hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1")) {
  throw new Error(`Refusing to reset non-local Meilisearch host: ${hostname}`);
}

const meili = new Meilisearch({ host, apiKey });
const { results: existingIndices } = await meili.getIndexes({ limit: 100 });

for (const { uid } of existingIndices) {
  const task = await meili.deleteIndex(uid);
  await meili.tasks.waitForTask(task.taskUid);
}

console.log("E2E Meilisearch: configuring fresh indices...");
await import("./meiliCreateAndConfigureIndices");
console.log("E2E Meilisearch: indexing seeded database...");
await import("./meiliMigrateScript");
console.log("E2E Meilisearch setup complete");

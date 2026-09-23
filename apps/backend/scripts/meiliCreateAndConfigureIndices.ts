import { MEILISEARCH_INDEX_DEFINITIONS } from "@reintersect/effect/types";
import { Meilisearch } from "meilisearch";
import { waitForMeilisearchTask } from "./meiliTasks";

const host = process.env.MEILISEARCH_URL;

if (!host) {
  throw new Error("MEILISEARCH_URL is not set");
}

const meili = new Meilisearch({
  host,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

if (process.env.APP_STAGE === "local-dev") {
  await meili.updateExperimentalFeatures({
    foreignKeys: true,
    multimodal: true,
  });
}

const existingIndexNames = new Set(
  (await meili.getRawIndexes({ limit: 1000 })).results.map(({ uid }) => uid),
);

for (const definition of MEILISEARCH_INDEX_DEFINITIONS) {
  if (!existingIndexNames.has(definition.name)) {
    const createTask = await meili.createIndex(definition.name, { primaryKey: "id" });
    await waitForMeilisearchTask(meili, createTask.taskUid);
  }

  const settingsTask = await meili.index(definition.name).updateSettings(definition.settings);
  await waitForMeilisearchTask(meili, settingsTask.taskUid);
}

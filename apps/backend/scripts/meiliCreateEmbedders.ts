import { MEILISEARCH_INDEX_DEFINITIONS } from "@reintersect/effect/types";
import { Meilisearch } from "meilisearch";
import { waitForMeilisearchTask } from "./meiliTasks";

const host = process.env.MEILISEARCH_URL;
const openAiApiKey = process.env.OPENAI_API_KEY;

if (!host) {
  throw new Error("MEILISEARCH_URL is not set");
}
if (!openAiApiKey) {
  throw new Error("OPENAI_API_KEY is not set");
}

const meili = new Meilisearch({
  host,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

for (const definition of MEILISEARCH_INDEX_DEFINITIONS) {
  const task = await meili.index(definition.name).updateEmbedders({
    [definition.embedder.name]: {
      ...definition.embedder.settings,
      apiKey: openAiApiKey,
    },
  });
  await waitForMeilisearchTask(meili, task.taskUid);
}

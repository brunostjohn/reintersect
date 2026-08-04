import { MEILISEARCH_INDEX_DEFINITIONS } from "@reintersect/effect/types";
import { Meilisearch } from "meilisearch";
import { embedderSettingsMatch } from "#meiliEmbedderConfiguration";
import { waitForMeilisearchTask } from "./meiliTasks";

const host = process.env.MEILISEARCH_URL;
const openAiApiKey = process.env.OPENAI_API_KEY;
// biome-ignore lint/suspicious/noUndeclaredEnvVars: This opt-in is for rotating the API key, which the API does not return.
const forceEmbedderUpdate = process.env.MEILISEARCH_FORCE_EMBEDDER_UPDATE === "true";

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
  const index = meili.index(definition.name);
  const desiredEmbedders = { [definition.embedder.name]: definition.embedder.settings };
  const existingEmbedders = await index.getEmbedders();

  if (!forceEmbedderUpdate && embedderSettingsMatch(existingEmbedders, desiredEmbedders)) {
    console.log(`Meilisearch embedder for ${definition.name} is unchanged; skipping update.`);
    continue;
  }

  const task = await index.updateEmbedders({
    [definition.embedder.name]: {
      ...definition.embedder.settings,
      apiKey: openAiApiKey,
    },
  });
  await waitForMeilisearchTask(meili, task.taskUid);
}

import { MEILISEARCH_INDEX_DEFINITIONS } from "@reintersect/effect/types";
import { type Embedder, Meilisearch } from "meilisearch";
import { embedderSettingsMatch } from "#meiliEmbedderConfiguration";
import { waitForMeilisearchTask } from "./meiliTasks";

const host = process.env.MEILISEARCH_URL;
const voyageApiKey = process.env.VOYAGE_API_KEY;
// biome-ignore lint/suspicious/noUndeclaredEnvVars: This opt-in is for rotating the API key, which the API does not return.
const forceEmbedderUpdate = process.env.MEILISEARCH_FORCE_EMBEDDER_UPDATE === "true";

if (!host) {
  throw new Error("MEILISEARCH_URL is not set");
}
if (!voyageApiKey) {
  throw new Error("VOYAGE_API_KEY is not set");
}

const meili = new Meilisearch({
  host,
  apiKey: process.env.MEILISEARCH_MASTER_KEY,
});

for (const definition of MEILISEARCH_INDEX_DEFINITIONS) {
  const index = meili.index(definition.name);
  const desiredName = definition.embedder.name;
  const desiredEmbedders = { [desiredName]: definition.embedder.settings };
  const existingEmbedders = (await index.getEmbedders()) ?? {};
  const retiredNames = Object.hasOwn(existingEmbedders, desiredName)
    ? Object.keys(existingEmbedders).filter((name) => name !== desiredName)
    : [];
  const needsUpdate =
    forceEmbedderUpdate || !embedderSettingsMatch(existingEmbedders, desiredEmbedders);

  if (!needsUpdate && retiredNames.length === 0) {
    console.log(`Meilisearch embedder for ${definition.name} is unchanged; skipping update.`);
    continue;
  }

  if (retiredNames.length > 0) {
    console.log(`Retiring Meilisearch embedders on ${definition.name}: ${retiredNames.join(", ")}`);
  }

  const task = await index.updateEmbedders({
    ...Object.fromEntries(retiredNames.map((name) => [name, null])),
    ...(needsUpdate
      ? { [desiredName]: { ...definition.embedder.settings, apiKey: voyageApiKey } as Embedder }
      : {}),
  });
  await waitForMeilisearchTask(meili, task.taskUid);
}

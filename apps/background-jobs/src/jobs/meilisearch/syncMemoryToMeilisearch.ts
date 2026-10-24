import { Effect } from "effect";
import { SyncMemoryToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncMemoryToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { syncMemoriesToMeilisearch } from "./syncMemoriesToMeilisearch";

export const syncMemoryToMeilisearch = Effect.fn("SyncMemoryToMeilisearchJob.run")(
  ({ memoryId }: { memoryId: string }) => syncMemoriesToMeilisearch({ memoryIds: [memoryId] }),
);

export const SyncMemoryToMeilisearch = implementJob(SyncMemoryToMeilisearchDefinition, {
  run: syncMemoryToMeilisearch,
});

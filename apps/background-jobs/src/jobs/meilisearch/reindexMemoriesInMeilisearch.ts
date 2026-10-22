import { Effect } from "effect";
import { ReindexMemoriesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexMemoriesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadLiveMemoryDocumentIds, loadMemoryDocumentsPage } from "./memoryDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexMemoriesInMeilisearch = implementJob(ReindexMemoriesInMeilisearchDefinition, {
  run: Effect.fn("ReindexMemoriesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "memories",
      loadLiveDocumentIds: loadLiveMemoryDocumentIds,
      loadPage: loadMemoryDocumentsPage,
      selectIndex: ({ memories }) => memories,
    });
  }),
});

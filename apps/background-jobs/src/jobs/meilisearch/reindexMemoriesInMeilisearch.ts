import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadLiveMemoryDocumentIds, loadMemoryDocumentsPage } from "./memoryDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexMemoriesInMeilisearch = createJob({
  id: "reindex-memories-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexMemoriesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "memories",
      loadLiveDocumentIds: loadLiveMemoryDocumentIds,
      loadPage: loadMemoryDocumentsPage,
      selectIndex: ({ memories }) => memories,
    });
  }),
  concurrency: 1,
});

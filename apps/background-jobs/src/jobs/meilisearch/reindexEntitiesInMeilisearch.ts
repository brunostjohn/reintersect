import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadEntityDocumentsPage, loadLiveEntityDocumentIds } from "./entityDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexEntitiesInMeilisearch = createJob({
  id: "reindex-entities-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexEntitiesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "entities",
      loadLiveDocumentIds: loadLiveEntityDocumentIds,
      loadPage: loadEntityDocumentsPage,
      selectIndex: ({ entities }) => entities,
    });
  }),
  concurrency: 1,
});

import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadAppObjectDocumentsPage, loadLiveAppObjectDocumentIds } from "./appObjectDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAppObjectsInMeilisearch = createJob({
  id: "reindex-app-objects-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexAppObjectsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "appObjects",
      loadLiveDocumentIds: loadLiveAppObjectDocumentIds,
      loadPage: loadAppObjectDocumentsPage,
      selectIndex: ({ appObjects }) => appObjects,
    });
  }),
  concurrency: 1,
});

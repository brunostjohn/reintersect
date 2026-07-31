import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadCircleDocumentsPage, loadLiveCircleDocumentIds } from "./circleDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCirclesInMeilisearch = createJob({
  id: "reindex-circles-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexCirclesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "circles",
      loadLiveDocumentIds: loadLiveCircleDocumentIds,
      loadPage: loadCircleDocumentsPage,
      selectIndex: ({ circles }) => circles,
    });
  }),
  concurrency: 1,
});

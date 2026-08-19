import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadDecisionDocumentsPage, loadLiveDecisionDocumentIds } from "./decisionDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexDecisionsInMeilisearch = createJob({
  id: "reindex-decisions-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexDecisionsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "decisions",
      loadLiveDocumentIds: loadLiveDecisionDocumentIds,
      loadPage: loadDecisionDocumentsPage,
      selectIndex: ({ decisions }) => decisions,
    });
  }),
  concurrency: 1,
});

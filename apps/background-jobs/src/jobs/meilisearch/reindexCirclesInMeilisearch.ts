import { Effect } from "effect";
import { ReindexCirclesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCirclesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadCircleDocumentsPage, loadLiveCircleDocumentIds } from "./circleDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCirclesInMeilisearch = implementJob(ReindexCirclesInMeilisearchDefinition, {
  run: Effect.fn("ReindexCirclesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "circles",
      loadLiveDocumentIds: loadLiveCircleDocumentIds,
      loadPage: loadCircleDocumentsPage,
      selectIndex: ({ circles }) => circles,
    });
  }),
});

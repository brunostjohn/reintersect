import { Effect } from "effect";
import { ReindexDecisionsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexDecisionsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadDecisionDocumentsPage, loadLiveDecisionDocumentIds } from "./decisionDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexDecisionsInMeilisearch = implementJob(ReindexDecisionsInMeilisearchDefinition, {
  run: Effect.fn("ReindexDecisionsInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "decisions",
      loadLiveDocumentIds: loadLiveDecisionDocumentIds,
      loadPage: loadDecisionDocumentsPage,
      selectIndex: ({ decisions }) => decisions,
    });
  }),
});

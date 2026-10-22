import { Effect } from "effect";
import { ReindexCallsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexCallsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { loadLiveCallDocumentIds, makeCallDocumentsPageLoader } from "./callsReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCallsInMeilisearch = implementJob(ReindexCallsInMeilisearchDefinition, {
  run: Effect.fn("ReindexCallsInMeilisearchJob.run")(function* () {
    const loadPage = yield* makeCallDocumentsPageLoader();

    yield* rebuildMeilisearchIndex({
      indexName: "calls",
      loadLiveDocumentIds: loadLiveCallDocumentIds,
      loadPage,
      selectIndex: ({ calls }) => calls,
    });
  }),
});

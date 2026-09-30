import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadLiveCallDocumentIds,
  makeCallDocumentsPageLoader,
  REINDEX_CALLS_JOB_ID,
} from "./callsReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexCallsInMeilisearch = createJob({
  id: REINDEX_CALLS_JOB_ID,
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexCallsInMeilisearchJob.run")(function* () {
    const loadPage = yield* makeCallDocumentsPageLoader();

    yield* rebuildMeilisearchIndex({
      indexName: "calls",
      loadLiveDocumentIds: loadLiveCallDocumentIds,
      loadPage,
      selectIndex: ({ calls }) => calls,
    });
  }),
  concurrency: 1,
});

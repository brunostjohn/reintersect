import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadDirectMessageDocumentsPage,
  loadLiveDirectMessageDocumentIds,
} from "./directMessageDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexDirectMessagesInMeilisearch = createJob({
  id: "reindex-direct-messages-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexDirectMessagesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "directMessages",
      loadLiveDocumentIds: loadLiveDirectMessageDocumentIds,
      loadPage: loadDirectMessageDocumentsPage,
      selectIndex: ({ directMessages }) => directMessages,
    });
  }),
  concurrency: 1,
});

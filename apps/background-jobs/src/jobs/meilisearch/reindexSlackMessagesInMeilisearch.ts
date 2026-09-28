import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";
import {
  loadLiveSlackMessageDocumentIds,
  loadSlackMessageDocumentsPage,
} from "./slackMessageDocuments";

export const ReindexSlackMessagesInMeilisearch = createJob({
  id: "reindex-slack-messages-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexSlackMessagesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "slackMessages",
      loadLiveDocumentIds: loadLiveSlackMessageDocumentIds,
      loadPage: loadSlackMessageDocumentsPage,
      selectIndex: ({ slackMessages }) => slackMessages,
    });
  }),
  concurrency: 1,
});

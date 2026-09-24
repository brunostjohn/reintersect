import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadLiveAgentMessageDocumentIds,
  makeAgentMessageDocumentsPageLoader,
  REINDEX_AGENT_MESSAGES_JOB_ID,
} from "./agentMessagesReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAgentMessagesInMeilisearch = createJob({
  id: REINDEX_AGENT_MESSAGES_JOB_ID,
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexAgentMessagesInMeilisearchJob.run")(function* () {
    const loadPage = yield* makeAgentMessageDocumentsPageLoader();

    yield* rebuildMeilisearchIndex({
      indexName: "agentMessages",
      loadLiveDocumentIds: loadLiveAgentMessageDocumentIds,
      loadPage,
      selectIndex: ({ agentMessages }) => agentMessages,
    });
  }),
  concurrency: 1,
});

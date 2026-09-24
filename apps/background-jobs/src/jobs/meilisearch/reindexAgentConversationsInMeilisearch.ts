import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadLiveAgentConversationDocumentIds,
  makeAgentConversationDocumentsPageLoader,
  REINDEX_AGENT_CONVERSATIONS_JOB_ID,
} from "./agentConversationsReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAgentConversationsInMeilisearch = createJob({
  id: REINDEX_AGENT_CONVERSATIONS_JOB_ID,
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexAgentConversationsInMeilisearchJob.run")(function* () {
    const loadPage = yield* makeAgentConversationDocumentsPageLoader();

    yield* rebuildMeilisearchIndex({
      indexName: "agentConversations",
      loadLiveDocumentIds: loadLiveAgentConversationDocumentIds,
      loadPage,
      selectIndex: ({ agentConversations }) => agentConversations,
    });
  }),
  concurrency: 1,
});

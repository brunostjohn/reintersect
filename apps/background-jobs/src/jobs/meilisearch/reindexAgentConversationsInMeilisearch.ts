import { Effect } from "effect";
import { ReindexAgentConversationsInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAgentConversationsInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  loadLiveAgentConversationDocumentIds,
  makeAgentConversationDocumentsPageLoader,
} from "./agentConversationsReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAgentConversationsInMeilisearch = implementJob(
  ReindexAgentConversationsInMeilisearchDefinition,
  {
    run: Effect.fn("ReindexAgentConversationsInMeilisearchJob.run")(function* () {
      const loadPage = yield* makeAgentConversationDocumentsPageLoader();

      yield* rebuildMeilisearchIndex({
        indexName: "agentConversations",
        loadLiveDocumentIds: loadLiveAgentConversationDocumentIds,
        loadPage,
        selectIndex: ({ agentConversations }) => agentConversations,
      });
    }),
  },
);

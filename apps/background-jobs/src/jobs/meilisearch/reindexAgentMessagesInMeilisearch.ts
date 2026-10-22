import { Effect } from "effect";
import { ReindexAgentMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexAgentMessagesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  loadLiveAgentMessageDocumentIds,
  makeAgentMessageDocumentsPageLoader,
} from "./agentMessagesReindexPage";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexAgentMessagesInMeilisearch = implementJob(
  ReindexAgentMessagesInMeilisearchDefinition,
  {
    run: Effect.fn("ReindexAgentMessagesInMeilisearchJob.run")(function* () {
      const loadPage = yield* makeAgentMessageDocumentsPageLoader();

      yield* rebuildMeilisearchIndex({
        indexName: "agentMessages",
        loadLiveDocumentIds: loadLiveAgentMessageDocumentIds,
        loadPage,
        selectIndex: ({ agentMessages }) => agentMessages,
      });
    }),
  },
);

import { Effect } from "effect";
import { ReindexDirectMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexDirectMessagesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  loadDirectMessageDocumentsPage,
  loadLiveDirectMessageDocumentIds,
} from "./directMessageDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexDirectMessagesInMeilisearch = implementJob(
  ReindexDirectMessagesInMeilisearchDefinition,
  {
    run: Effect.fn("ReindexDirectMessagesInMeilisearchJob.run")(function* (_payload, _mutationId) {
      yield* rebuildMeilisearchIndex({
        indexName: "directMessages",
        loadLiveDocumentIds: loadLiveDirectMessageDocumentIds,
        loadPage: loadDirectMessageDocumentsPage,
        selectIndex: ({ directMessages }) => directMessages,
      });
    }),
  },
);

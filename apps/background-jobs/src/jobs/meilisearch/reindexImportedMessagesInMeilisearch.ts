import { Effect } from "effect";
import { ReindexImportedMessagesInMeilisearchDefinition } from "#jobDefinitions/meilisearch/reindexImportedMessagesInMeilisearch";
import { implementJob } from "#lib/jobs/index";
import {
  loadImportedMessageDocumentsPage,
  loadLiveImportedMessageDocumentIds,
} from "./importedMessageDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexImportedMessagesInMeilisearch = implementJob(
  ReindexImportedMessagesInMeilisearchDefinition,
  {
    run: Effect.fn("ReindexImportedMessagesInMeilisearchJob.run")(
      function* (_payload, _mutationId) {
        yield* rebuildMeilisearchIndex({
          indexName: "importedMessages",
          loadLiveDocumentIds: loadLiveImportedMessageDocumentIds,
          loadPage: loadImportedMessageDocumentsPage,
          selectIndex: ({ importedMessages }) => importedMessages,
        });
      },
    ),
  },
);

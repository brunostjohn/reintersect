import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadImportedMessageDocumentsPage,
  loadLiveImportedMessageDocumentIds,
} from "./importedMessageDocuments";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

export const ReindexImportedMessagesInMeilisearch = createJob({
  id: "reindex-imported-messages-in-meilisearch",
  payload: Schema.Struct({}),
  run: Effect.fn("ReindexImportedMessagesInMeilisearchJob.run")(function* (_payload, _mutationId) {
    yield* rebuildMeilisearchIndex({
      indexName: "importedMessages",
      loadLiveDocumentIds: loadLiveImportedMessageDocumentIds,
      loadPage: loadImportedMessageDocumentsPage,
      selectIndex: ({ importedMessages }) => importedMessages,
    });
  }),
  concurrency: 1,
});

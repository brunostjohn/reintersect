import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import {
  loadDirectMessageDocument,
  loadLiveDirectMessageDocumentIds,
} from "./directMessageDocuments";

const deleteDirectMessageDocument = Effect.fn("SyncDirectMessageToMeilisearchJob.delete")(
  function* (messageId: string) {
    const meilisearch = yield* MeilisearchService;

    const task = yield* meilisearch.directMessages.deleteDocument(messageId);
    yield* meilisearch.waitForTask(task.taskUid);
  },
);

export const syncDirectMessageToMeilisearch = Effect.fn("SyncDirectMessageToMeilisearchJob.run")(
  function* ({ messageId }: { readonly messageId: string }) {
    const meilisearch = yield* MeilisearchService;

    const document = yield* loadDirectMessageDocument(messageId);

    if (Option.isNone(document)) return yield* deleteDirectMessageDocument(messageId);

    const task = yield* meilisearch.directMessages.addDocument(document.value);
    yield* meilisearch.waitForTask(task.taskUid);

    const live = yield* loadLiveDirectMessageDocumentIds([messageId]);

    if (!Array.contains(live, messageId)) yield* deleteDirectMessageDocument(messageId);
  },
);

export const SyncDirectMessageToMeilisearch = createJob({
  id: "sync-direct-message-to-meilisearch",
  payload: Schema.Struct({ messageId: Schema.String }),
  run: syncDirectMessageToMeilisearch,
  concurrency: 1,
});

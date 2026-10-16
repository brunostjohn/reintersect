import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { loadAppObjectDocument } from "./appObjectDocuments";

export const syncAppObjectToMeilisearch = Effect.fn("SyncAppObjectToMeilisearchJob.run")(
  function* ({ objectId }: { readonly objectId: string }) {
    const meilisearch = yield* MeilisearchService;

    const document = yield* loadAppObjectDocument(objectId);
    const task = yield* Option.match(document, {
      onNone: () => meilisearch.appObjects.deleteDocument(objectId),
      onSome: (indexed) => meilisearch.appObjects.addDocument(indexed),
    });

    yield* meilisearch.waitForTask(task.taskUid);
  },
);

export const SyncAppObjectToMeilisearch = createJob({
  id: "sync-app-object-to-meilisearch",
  payload: Schema.Struct({ objectId: Schema.String }),
  run: syncAppObjectToMeilisearch,
  concurrency: 4,
});

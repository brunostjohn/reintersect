import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { SyncAppObjectToMeilisearchDefinition } from "#jobDefinitions/meilisearch/syncAppObjectToMeilisearch";
import { implementJob } from "#lib/jobs/index";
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

export const SyncAppObjectToMeilisearch = implementJob(SyncAppObjectToMeilisearchDefinition, {
  run: syncAppObjectToMeilisearch,
});

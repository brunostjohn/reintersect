import { MeilisearchService } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { appInstallObjectsFilter } from "./appObjectDocuments";

export const removeAppInstallObjectsFromMeilisearch = Effect.fn(
  "RemoveAppInstallObjectsFromMeilisearchJob.run",
)(function* ({ installIds }: { readonly installIds: ReadonlyArray<string> }) {
  const meilisearch = yield* MeilisearchService;

  const task = yield* meilisearch.appObjects.deleteDocuments({
    filter: appInstallObjectsFilter(installIds),
  });

  yield* meilisearch.waitForTask(task.taskUid);
});

export const RemoveAppInstallObjectsFromMeilisearch = createJob({
  id: "remove-app-install-objects-from-meilisearch",
  payload: Schema.Struct({ installIds: Schema.NonEmptyArray(Schema.String) }),
  run: removeAppInstallObjectsFromMeilisearch,
});

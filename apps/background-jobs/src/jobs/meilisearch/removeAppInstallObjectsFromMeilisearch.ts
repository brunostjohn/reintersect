import { MeilisearchService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { RemoveAppInstallObjectsFromMeilisearchDefinition } from "#jobDefinitions/meilisearch/removeAppInstallObjectsFromMeilisearch";
import { implementJob } from "#lib/jobs/index";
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

export const RemoveAppInstallObjectsFromMeilisearch = implementJob(
  RemoveAppInstallObjectsFromMeilisearchDefinition,
  {
    run: removeAppInstallObjectsFromMeilisearch,
  },
);

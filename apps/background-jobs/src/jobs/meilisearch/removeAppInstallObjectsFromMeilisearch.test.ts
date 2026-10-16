import { describe, expect, it } from "@effect/vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import { removeAppInstallObjectsFromMeilisearch } from "./removeAppInstallObjectsFromMeilisearch";

describe("removeAppInstallObjectsFromMeilisearch", () => {
  it.effect("deletes every indexed object of the given installs by filter", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* removeAppInstallObjectsFromMeilisearch({ installIds: ["install-1", "install-2"] });

      const appObjects = yield* meilisearch.getAppObjects;

      expect(appObjects.deletedByFilter).toEqual([
        { filter: 'installId IN ["install-1", "install-2"]' },
      ]);
      expect(appObjects.deleted).toEqual([]);
      expect(yield* meilisearch.getWaitedTaskUids).toHaveLength(1);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});

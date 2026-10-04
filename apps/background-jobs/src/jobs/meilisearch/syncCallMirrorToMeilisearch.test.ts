import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, PosthogTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CALL_MIRROR_ROW } from "./callTranscriptFixtures";
import { syncCallMirrorToMeilisearch } from "./syncCallMirrorToMeilisearch";

const testLayer = (mirror: typeof CALL_MIRROR_ROW | null) => {
  const findMirror = vi.fn((_query: unknown) => Effect.succeed(mirror));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, { connectCallMirror: { findFirst: findMirror } } as never),
    MeilisearchTestLayer,
    PosthogTestLayer,
  );

  return { findMirror, layer };
};

describe("syncCallMirrorToMeilisearch", () => {
  it.effect("indexes an ended mirror into calls for the peer's circle", () => {
    const { findMirror, layer } = testLayer(CALL_MIRROR_ROW);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallMirrorToMeilisearch({ mirrorId: "mirror-1" });

      const calls = yield* meilisearch.getCalls;

      expect(calls.added).toStrictEqual([
        expect.objectContaining({
          id: "callmirror_mirror-1",
          kind: "call",
          callId: "mirror-1",
          orgId: "org-2",
          circleIds: ["circle-2"],
        }),
      ]);
      expect(calls.deleted).toStrictEqual([]);
      expect(findMirror).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: "mirror-1",
            status: "ended",
            processingStatus: { in: ["ready", "skipped"] },
            recapDeletedAt: null,
          },
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("removes the document once the mirror is gone or no longer indexable", () => {
    const { layer } = testLayer(null);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncCallMirrorToMeilisearch({ mirrorId: "mirror-1" });

      const calls = yield* meilisearch.getCalls;

      expect(calls.added).toStrictEqual([]);
      expect(calls.deleted).toStrictEqual(["callmirror_mirror-1"]);
    }).pipe(Effect.provide(layer));
  });
});

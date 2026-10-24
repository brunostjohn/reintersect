import type { VideoProgress } from "./videoReadiness";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { Audience } from "#ai/tools/audience";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { awaitVideoReady, videoProcessingOutcome } from "./videoReadiness";

const READY = {
  status: "Ready",
  transcriptStatus: "Ready",
  staticRenditionStatus: "Ready",
} satisfies VideoProgress;

const PREPARING = {
  status: "Preparing",
  transcriptStatus: "Pending",
  staticRenditionStatus: "Pending",
} satisfies VideoProgress;

const VIDEO = {
  id: "asset-video",
  fileName: "demo.mp4",
  mimeType: "video/mp4",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  videoAsset: null,
};

const IMAGE = {
  id: "asset-image",
  fileName: "diagram.png",
  mimeType: "image/png",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
};

const fixture = (rows: ReadonlyArray<VideoProgress | null>) => {
  const reads: Array<string> = [];
  const test = accessibleAssetLayer({ files: [VIDEO, IMAGE] });
  const prisma = Layer.effect(
    PrismaService,
    Effect.map(
      PrismaService,
      (db) =>
        ({
          ...db,
          videoAsset: {
            findUnique: ({ where }: { readonly where: { readonly fileUploadId: string } }) =>
              Effect.sync(() => {
                reads.push(where.fileUploadId);

                return rows[Math.min(reads.length, rows.length) - 1] ?? null;
              }),
          },
        }) as never,
    ),
  ).pipe(Layer.provide(test.layer));

  return { layer: Layer.merge(test.layer, prisma), reads };
};

const CALLER = Audience.Caller();

describe("videoProcessingOutcome", () => {
  it.each([
    { label: "no processing record yet", progress: Option.none(), outcome: "still_processing" },
    {
      label: "an upload still arriving",
      progress: Option.some({ ...READY, status: "Uploading" as const }),
      outcome: "still_processing",
    },
    { label: "a preparing asset", progress: Option.some(PREPARING), outcome: "still_processing" },
    {
      label: "a ready asset with a pending transcript",
      progress: Option.some({ ...READY, transcriptStatus: "Pending" as const }),
      outcome: "still_processing",
    },
    {
      label: "a ready asset with a pending rendition",
      progress: Option.some({ ...READY, staticRenditionStatus: "Pending" as const }),
      outcome: "still_processing",
    },
    { label: "a fully ready asset", progress: Option.some(READY), outcome: "ready" },
    {
      label: "a silent video with a skipped rendition",
      progress: Option.some({
        ...READY,
        transcriptStatus: "None" as const,
        staticRenditionStatus: "Skipped" as const,
      }),
      outcome: "ready",
    },
    {
      label: "a ready asset whose transcript and rendition failed",
      progress: Option.some({
        ...READY,
        transcriptStatus: "Failed" as const,
        staticRenditionStatus: "Errored" as const,
      }),
      outcome: "ready",
    },
    {
      label: "an errored asset",
      progress: Option.some({ ...PREPARING, status: "Errored" as const }),
      outcome: "failed",
    },
  ])("treats $label as $outcome", ({ progress, outcome }) => {
    expect(videoProcessingOutcome(progress)).toBe(outcome);
  });
});

describe("awaitVideoReady", () => {
  it.effect("returns at once when the video is already ready", () => {
    const test = fixture([READY]);

    return Effect.gen(function* () {
      const result = yield* awaitVideoReady({
        assetId: VIDEO.id,
        audience: CALLER,
        maxWait: Duration.seconds(60),
      });

      expect(result).toStrictEqual({ outcome: "ready", waitedMs: 0 });
      expect(test.reads).toEqual([VIDEO.id]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("keeps reading until processing settles", () => {
    const test = fixture([null, PREPARING, READY]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        awaitVideoReady({ assetId: VIDEO.id, audience: CALLER, maxWait: Duration.seconds(60) }),
      );

      yield* TestClock.adjust("1 minute");

      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("ready");
      expect(result.waitedMs).toBeGreaterThan(0);
      expect(result.waitedMs).toBeLessThan(Duration.toMillis(Duration.seconds(60)));
      expect(test.reads).toEqual([VIDEO.id, VIDEO.id, VIDEO.id]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reports a failed video as soon as processing errors", () => {
    const test = fixture([PREPARING, { ...PREPARING, status: "Errored" }]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        awaitVideoReady({ assetId: VIDEO.id, audience: CALLER, maxWait: Duration.seconds(60) }),
      );

      yield* TestClock.adjust("1 minute");

      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("failed");
      expect(test.reads).toHaveLength(2);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("stops at the wait bound and says the video is still processing", () => {
    const test = fixture([PREPARING]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        awaitVideoReady({ assetId: VIDEO.id, audience: CALLER, maxWait: Duration.seconds(10) }),
      );

      yield* TestClock.adjust("5 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("still_processing");
      expect(result.waitedMs).toBeGreaterThanOrEqual(10_000);
      expect(result.waitedMs).toBeLessThan(14_000);
      expect(test.reads.length).toBeGreaterThan(1);
      expect(test.reads.length).toBeLessThanOrEqual(6);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("refuses a video the audience cannot see without reading its progress", () => {
    const test = fixture([READY]);

    return Effect.gen(function* () {
      const error = yield* Effect.flip(
        awaitVideoReady({
          assetId: VIDEO.id,
          audience: Audience.Circle({
            circleId: "circle-1",
            allowedCircleIds: ["circle-1"],
            sourcePostId: "post-1",
            sourceReplyId: Option.none(),
          }),
          maxWait: Duration.seconds(60),
        }),
      );

      expect(error._tag).toBe("AssetNotFoundError");
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("does not wait on an asset that is not a video", () => {
    const test = fixture([PREPARING]);

    return Effect.gen(function* () {
      const result = yield* awaitVideoReady({
        assetId: IMAGE.id,
        audience: CALLER,
        maxWait: Duration.seconds(60),
      });

      expect(result).toStrictEqual({ outcome: "ready", waitedMs: 0 });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});

import type { VideoProgress } from "#assets/videoReadiness";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Fiber, Layer, Option, Schema, TestClock } from "effect";
import { waitForVideoModelOutput } from "#ai/waitForVideoModelOutput";
import { PageRender } from "#services/pageRender";
import { VideoMedia } from "#services/videoMedia";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { AssetViewContext, ViewAssetLive } from "./viewAsset";
import {
  AGENT_STILL_PROCESSING_NOTE,
  FAILED_VIDEO_NOTE,
  WaitForVideo,
  WaitForVideoLive,
} from "./waitForVideo";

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
  videoAsset: {
    status: "Ready" as const,
    playbackId: "playback-1",
    durationMs: 90_000,
    transcriptStatus: "Ready" as const,
    staticRenditionStatus: "Ready" as const,
  },
};

const CUES = [
  { fileUploadId: VIDEO.id, seq: 1, startMs: 2000, endMs: 6000, text: "Welcome to the review." },
  { fileUploadId: VIDEO.id, seq: 2, startMs: 40_000, endMs: 44_000, text: "Rollout is Monday." },
];

const fixture = (rows: ReadonlyArray<VideoProgress>) => {
  const reads: Array<string> = [];
  const test = accessibleAssetLayer({ files: [VIDEO], cues: CUES });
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
  const videoMedia = VideoMedia.make({
    fetchFrame: ({ timeMs }) => Effect.succeed(Buffer.from(`frame-${timeMs}`)),
    fetchRendition: () => Effect.dieMessage("fetchRendition is not used by WaitForVideo"),
  });
  const pageRender = PageRender.make({
    ensurePageRender: () => Effect.dieMessage("ensurePageRender is not used by WaitForVideo"),
  });

  return {
    layer: Layer.mergeAll(
      test.layer,
      prisma,
      Layer.succeed(AssetViewContext, { codingEnabled: false, inputModalities: ["text", "image"] }),
      Layer.succeed(VideoMedia, videoMedia),
      Layer.succeed(PageRender, pageRender),
    ),
    reads,
  };
};

describe("WaitForVideo", () => {
  it.effect("returns exactly the ViewAsset view once the video is ready", () => {
    const test = fixture([PREPARING, READY]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(WaitForVideoLive({ assetId: VIDEO.id }));

      yield* TestClock.adjust("1 minute");

      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual(yield* ViewAssetLive({ assetId: VIDEO.id }));
      expect(result).toMatchObject({
        delivery: "text",
        video: { status: "ready", transcript: "ready" },
      });
      expect(test.reads).toHaveLength(2);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("says plainly when the video failed to process", () => {
    const test = fixture([{ ...PREPARING, status: "Errored" }]);

    return Effect.gen(function* () {
      const result = yield* WaitForVideoLive({ assetId: VIDEO.id });

      expect(result).toStrictEqual({
        status: "failed",
        assetId: VIDEO.id,
        note: FAILED_VIDEO_NOTE,
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("waits five minutes by default before saying the video is still processing", () => {
    const test = fixture([PREPARING]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(WaitForVideoLive({ assetId: VIDEO.id }));

      yield* TestClock.adjust("4 minutes");

      expect(Option.isNone(yield* Fiber.poll(fiber))).toBe(true);

      yield* TestClock.adjust("2 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({
        status: "still_processing",
        assetId: VIDEO.id,
        note: AGENT_STILL_PROCESSING_NOTE,
      });
      expect("waitedSeconds" in result && result.waitedSeconds).toBeGreaterThanOrEqual(300);
      expect("waitedSeconds" in result && result.waitedSeconds).toBeLessThan(305);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("never waits past ten minutes", () => {
    const test = fixture([PREPARING]);

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        WaitForVideoLive({ assetId: VIDEO.id, maxWaitSeconds: 3600 }),
      );

      yield* TestClock.adjust("30 minutes");

      const result = yield* Fiber.join(fiber);

      expect(result).toMatchObject({ status: "still_processing" });
      expect("waitedSeconds" in result && result.waitedSeconds).toBeGreaterThanOrEqual(600);
      expect("waitedSeconds" in result && result.waitedSeconds).toBeLessThan(605);
    }).pipe(Effect.provide(test.layer));
  });

  it("offers up to ten minutes of waiting to the main agent and harnesses", () => {
    const decode = Schema.decodeUnknownEither(WaitForVideo.parametersSchema);

    expect(Either.isRight(decode({ assetId: VIDEO.id, maxWaitSeconds: 600 }))).toBe(true);
    expect(Either.isLeft(decode({ assetId: VIDEO.id, maxWaitSeconds: 601 }))).toBe(true);
    expect(Either.isLeft(decode({ assetId: VIDEO.id, maxWaitSeconds: 0 }))).toBe(true);
  });
});

describe("waitForVideoModelOutput", () => {
  it.effect("passes a still processing result through as JSON", () => {
    const test = fixture([PREPARING]);
    const output = {
      status: "still_processing" as const,
      assetId: VIDEO.id,
      waitedSeconds: 300,
      note: AGENT_STILL_PROCESSING_NOTE,
    };

    return Effect.gen(function* () {
      const result = yield* waitForVideoModelOutput({
        codingEnabled: false,
        inputModalities: ["text", "image"],
        input: { assetId: VIDEO.id },
        output,
      });

      expect(result).toStrictEqual({ type: "json", value: output });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("attaches the ready view's keyframes as images", () => {
    const test = fixture([READY]);

    return Effect.gen(function* () {
      const output = yield* WaitForVideoLive({ assetId: VIDEO.id });
      const result = yield* waitForVideoModelOutput({
        codingEnabled: false,
        inputModalities: ["text", "image"],
        input: { assetId: VIDEO.id },
        output,
      });

      expect(result.type).toBe("content");
      expect(JSON.stringify(result)).toContain("frame-0m07s.jpg");
      expect(JSON.stringify(result)).toContain("frame-1m22s.jpg");
    }).pipe(Effect.provide(test.layer));
  });
});

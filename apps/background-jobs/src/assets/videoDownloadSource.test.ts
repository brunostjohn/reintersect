import type { AccessibleAsset } from "#assets/accessibleAsset";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Exit, Layer } from "effect";
import {
  chooseVideoDownloadSource,
  VideoDownloadError,
  videoDownloadAvailable,
} from "#assets/videoDownloadSource";
import { VideoMedia, VideoMediaError } from "#services/videoMedia";

const MAX_BYTES = 100;
const MP4_BYTES = Buffer.from([9, 9, 9, 9]);
const UPLOAD_BYTES = new Uint8Array([1, 2, 3]);

const READY_VIDEO: NonNullable<AccessibleAsset["videoAsset"]> = {
  status: "Ready",
  playbackId: "playback-1",
  durationMs: 83_000,
  transcriptStatus: "Ready",
  staticRenditionStatus: "Ready",
};

const PENDING_VIDEO: NonNullable<AccessibleAsset["videoAsset"]> = {
  ...READY_VIDEO,
  status: "Preparing",
  staticRenditionStatus: "Pending",
};

const videoUpload = (overrides: Partial<AccessibleAsset>): AccessibleAsset => ({
  id: "asset-1",
  fileName: "Demo take.mov",
  memberId: "member-1",
  mimeType: "video/quicktime",
  fileSize: 3,
  width: null,
  transformStatus: null,
  transformRevision: 0,
  bucket: "agent-attachments",
  objectUrl: "org-1/agent-attachments/asset-1",
  uploadLocation: null,
  locationId: "message-1",
  agentConversationId: "conversation-1",
  agentConversationAttachment: { id: "attachment-1" },
  member: { organizationId: "org-1" },
  videoAsset: READY_VIDEO,
  ...overrides,
});

const sourceLayer = (rendition: Effect.Effect<Buffer<ArrayBuffer>, VideoMediaError>) => {
  const renditionRequests: Array<string> = [];
  const layer = Layer.mergeAll(
    Layer.succeed(
      VideoMedia,
      VideoMedia.make({
        fetchFrame: () => Effect.dieMessage("fetchFrame is not used for downloads"),
        fetchRendition: ({ playbackId }) =>
          Effect.sync(() => renditionRequests.push(playbackId)).pipe(Effect.andThen(rendition)),
      }),
    ),
    Layer.succeed(S3Service, {
      agentAttachmentsBucket: "agent-attachments",
      readAgentAttachment: () => Effect.succeed(UPLOAD_BYTES),
    } as never),
  );

  return { layer, renditionRequests };
};

const tooLargeRendition = Effect.fail(
  new VideoMediaError({ reason: "TooLarge", message: "too large" }),
);

describe("chooseVideoDownloadSource", () => {
  it.effect("downloads the mp4 rendition of a ready video", () => {
    const test = sourceLayer(Effect.succeed(MP4_BYTES));

    return Effect.gen(function* () {
      const chosen = yield* chooseVideoDownloadSource({
        asset: videoUpload({}),
        maxBytes: MAX_BYTES,
      });

      expect(chosen).toStrictEqual({
        source: "mux",
        bytes: MP4_BYTES,
        durationMs: 83_000,
        fileName: "Demo take.mp4",
      });
      expect(test.renditionRequests).toEqual(["playback-1"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("falls back to the upload copy when the rendition is too large", () => {
    const test = sourceLayer(tooLargeRendition);

    return Effect.gen(function* () {
      const chosen = yield* chooseVideoDownloadSource({
        asset: videoUpload({}),
        maxBytes: MAX_BYTES,
      });

      expect(chosen).toStrictEqual({
        source: "r2",
        bytes: UPLOAD_BYTES,
        durationMs: 83_000,
        fileName: "Demo take.mov",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("reads the upload copy while the rendition is pending", () => {
    const test = sourceLayer(Effect.succeed(MP4_BYTES));

    return Effect.gen(function* () {
      const chosen = yield* chooseVideoDownloadSource({
        asset: videoUpload({ videoAsset: PENDING_VIDEO }),
        maxBytes: MAX_BYTES,
      });

      expect(chosen.source).toBe("r2");
      expect(test.renditionRequests).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails NotReady for a pending Mux-only video", () => {
    const test = sourceLayer(Effect.succeed(MP4_BYTES));

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        chooseVideoDownloadSource({
          asset: videoUpload({ bucket: "mux", videoAsset: PENDING_VIDEO }),
          maxBytes: MAX_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new VideoDownloadError({ reason: "NotReady", message: "The video is still processing." }),
        ),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails TooLarge when the rendition is too large and no upload copy exists", () => {
    const test = sourceLayer(tooLargeRendition);

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        chooseVideoDownloadSource({
          asset: videoUpload({ bucket: "mux" }),
          maxBytes: MAX_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new VideoDownloadError({
            reason: "TooLarge",
            message: "The processed video exceeds the size limit.",
          }),
        ),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("fails Skipped for a Mux-only video without a downloadable rendition", () => {
    const test = sourceLayer(Effect.succeed(MP4_BYTES));

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        chooseVideoDownloadSource({
          asset: videoUpload({
            bucket: "mux",
            videoAsset: { ...READY_VIDEO, staticRenditionStatus: "Skipped" },
          }),
          maxBytes: MAX_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new VideoDownloadError({
            reason: "Skipped",
            message: "No downloadable rendition exists for this video.",
          }),
        ),
      );
      expect(test.renditionRequests).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("checks the upload copy against the limit instead of trusting the rendition", () => {
    const test = sourceLayer(tooLargeRendition);

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(
        chooseVideoDownloadSource({
          asset: videoUpload({ fileSize: MAX_BYTES + 1 }),
          maxBytes: MAX_BYTES,
        }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new VideoDownloadError({
            reason: "TooLarge",
            message: "The original video exceeds the size limit.",
          }),
        ),
      );
    }).pipe(Effect.provide(test.layer));
  });
});

describe("videoDownloadAvailable", () => {
  it.each([
    { bucket: "agent-attachments", videoAsset: null, expected: true },
    { bucket: "mux", videoAsset: null, expected: false },
    { bucket: "mux", videoAsset: READY_VIDEO, expected: true },
    {
      bucket: "mux",
      videoAsset: { ...READY_VIDEO, staticRenditionStatus: "Skipped" as const },
      expected: false,
    },
    { bucket: "mux", videoAsset: { ...READY_VIDEO, status: "Errored" as const }, expected: false },
  ])(
    "$bucket with $videoAsset.staticRenditionStatus is $expected",
    ({ expected, ...candidate }) => {
      expect(videoDownloadAvailable(candidate)).toBe(expected);
    },
  );
});

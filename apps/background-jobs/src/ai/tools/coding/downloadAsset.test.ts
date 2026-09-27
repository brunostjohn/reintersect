import type { AccessibleAsset } from "#assets/accessibleAsset";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { VideoMedia, VideoMediaError } from "#services/videoMedia";
import { accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { CodingConversationContext } from "./context";
import { DownloadAssetLive } from "./downloadAsset";

const callerLayer = Layer.mergeAll(
  Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
  Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
);

const MP4_BYTES = Buffer.from([9, 9, 9, 9]);

const READY_VIDEO: NonNullable<AccessibleAsset["videoAsset"]> = {
  status: "Ready",
  playbackId: "playback-1",
  durationMs: 83_000,
  transcriptStatus: "Ready",
  staticRenditionStatus: "Ready",
};

interface DownloadFixtureOptions {
  readonly memberId?: string;
  readonly fileSize?: number;
  readonly mimeType?: string;
  readonly sharedWithCaller?: boolean;
  readonly fileName?: string;
  readonly bucket?: string;
  readonly videoAsset?: AccessibleAsset["videoAsset"];
  readonly rendition?: Effect.Effect<Buffer<ArrayBuffer>, VideoMediaError>;
}

const downloadFixture = ({
  memberId = "member-1",
  fileSize = 3,
  mimeType = "application/pdf",
  sharedWithCaller = false,
  fileName = "Q3 report (final).pdf",
  bucket,
  videoAsset = null,
  rendition = Effect.succeed(MP4_BYTES),
}: DownloadFixtureOptions) => {
  const commands: Array<string> = [];
  const written: Array<{ readonly path: string; readonly content: Uint8Array }> = [];
  const assets = accessibleAssetLayer({
    files: [{ id: "asset-1", fileName, mimeType, fileSize, memberId, videoAsset }],
    sharedWithCaller,
  });
  const bucketOverride = Layer.effect(
    PrismaService,
    Effect.map(
      PrismaService,
      (db) =>
        ({
          ...db,
          fileUpload: {
            findUnique: (args: never) =>
              db.fileUpload
                .findUnique(args)
                .pipe(
                  Effect.map((row) =>
                    row === null || bucket === undefined ? row : { ...row, bucket },
                  ),
                ),
          },
        }) as never,
    ),
  ).pipe(Layer.provide(assets.layer));
  const layer = Layer.mergeAll(
    callerLayer,
    assets.layer,
    bucketOverride,
    Layer.succeed(
      VideoMedia,
      VideoMedia.make({
        fetchFrame: () => Effect.dieMessage("fetchFrame is not used by DownloadAsset"),
        fetchRendition: () => rendition,
      }),
    ),
    Layer.succeed(CodingWorkspace, {
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          absolute: path,
          display: path,
          sandbox: {
            executeCommand: ({ command }: { readonly command: string }) =>
              Effect.sync(() => {
                commands.push(command);

                return { exitCode: 0, stdout: "", stderr: "" };
              }),
            writeFiles: (
              files: ReadonlyArray<{ readonly path: string; readonly content: Uint8Array }>,
            ) =>
              Effect.sync(() => {
                written.push(...files);
              }),
          },
        }),
    } as unknown as CodingWorkspace),
  );

  return { layer, commands, written };
};

describe("DownloadAssetLive", () => {
  it.scoped("writes the asset bytes under the default assets directory", () => {
    const test = downloadFixture({});

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result).toStrictEqual({
        path: "/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf",
        bytes: 3,
        mediaCategory: "pdf",
      });
      expect(test.commands).toEqual(["mkdir -p -- '/reintersect/sandbox/assets'"]);
      expect(test.written).toEqual([
        {
          path: "/reintersect/sandbox/assets/asset-1-Q3_report_final_.pdf",
          content: new Uint8Array([1, 2, 3]),
        },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("writes to an explicit path", () => {
    const test = downloadFixture({});

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({
        assetId: "asset-1",
        path: "/reintersect/sandbox/work/report.pdf",
      });

      expect(result.path).toBe("/reintersect/sandbox/work/report.pdf");
      expect(test.commands).toEqual(["mkdir -p -- '/reintersect/sandbox/work'"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("downloads a chat attachment from a conversation shared with the caller", () => {
    const test = downloadFixture({ memberId: "member-2", sharedWithCaller: true });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.bytes).toBe(3);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports another member's attachment as ASSET_NOT_FOUND to a stranger", () => {
    const test = downloadFixture({ memberId: "member-2" });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({ _tag: "CodingActionableError", code: "ASSET_NOT_FOUND" });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("rejects assets above the published file cap", () => {
    const test = downloadFixture({ fileSize: 251 * 1024 * 1024 });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({ code: "OUTPUT_LIMIT_EXCEEDED" });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports the shared asset kind for text-like MIME types", () => {
    const test = downloadFixture({ fileName: "settings.json", mimeType: "application/json" });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result.mediaCategory).toBe("text");
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("copies the processed mp4 of a ready video with an .mp4 name", () => {
    const test = downloadFixture({
      fileName: "Demo take.mov",
      mimeType: "video/quicktime",
      videoAsset: READY_VIDEO,
    });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result).toStrictEqual({
        path: "/reintersect/sandbox/assets/asset-1-Demo_take.mp4",
        bytes: 4,
        mediaCategory: "video",
        source: "mux",
        durationMs: 83_000,
      });
      expect(test.written).toEqual([
        { path: "/reintersect/sandbox/assets/asset-1-Demo_take.mp4", content: MP4_BYTES },
      ]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("falls back to the original upload when the rendition is too large", () => {
    const test = downloadFixture({
      fileName: "Demo take.mov",
      mimeType: "video/quicktime",
      videoAsset: READY_VIDEO,
      rendition: Effect.fail(new VideoMediaError({ reason: "TooLarge", message: "too large" })),
    });

    return Effect.gen(function* () {
      const result = yield* DownloadAssetLive({ assetId: "asset-1" });

      expect(result).toMatchObject({
        path: "/reintersect/sandbox/assets/asset-1-Demo_take.mov",
        bytes: 3,
        source: "r2",
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports a video too large in every source as OUTPUT_LIMIT_EXCEEDED", () => {
    const test = downloadFixture({
      fileSize: 251 * 1024 * 1024,
      mimeType: "video/mp4",
      videoAsset: READY_VIDEO,
      rendition: Effect.fail(new VideoMediaError({ reason: "TooLarge", message: "too large" })),
    });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({ code: "OUTPUT_LIMIT_EXCEEDED" });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("says a Mux-only video whose rendition was skipped has no file to copy", () => {
    const test = downloadFixture({
      mimeType: "video/mp4",
      bucket: "mux",
      videoAsset: { ...READY_VIDEO, staticRenditionStatus: "Skipped" },
    });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(DownloadAssetLive({ assetId: "asset-1" }));

      expect(error).toMatchObject({
        code: "UNSUPPORTED_MEDIA",
        message: "No downloadable rendition exists for this video, so there is no file to copy.",
        suggestedRecovery: "Use ViewAsset to read its transcript and see still frames instead.",
      });
      expect(test.written).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});

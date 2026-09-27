import type { Tool } from "@effect/ai";
import type { DownloadAsset } from "./tools";
import { Effect, Match } from "effect";
import { type AccessibleAsset, loadAccessibleAsset } from "#assets/accessibleAsset";
import { assetKind } from "#assets/assetDocument";
import { readUploadBytes } from "#assets/readUploadBytes";
import { chooseVideoDownloadSource, type VideoDownloadError } from "#assets/videoDownloadSource";
import { CodingWorkspace } from "#services/codingWorkspace";
import { environmentFailure, shellQuote } from "#services/codingWorkspaceHelpers";
import { MAX_PUBLISHED_FILE_BYTES } from "#services/codingWorkspacePublish";
import { CodingActionableError } from "./errors";

const ASSET_DOWNLOAD_DIRECTORY = "/reintersect/sandbox/assets";

const safeAssetFileName = (fileName: string) =>
  fileName
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120) || "file";

const tooLarge = () =>
  new CodingActionableError({
    code: "OUTPUT_LIMIT_EXCEEDED",
    message: "This attachment is too large to copy into the sandbox.",
    suggestedRecovery: "Ask the user for a smaller file or the part that matters.",
  });

const videoDownloadFailure = (error: VideoDownloadError) =>
  Match.value(error.reason).pipe(
    Match.when("TooLarge", tooLarge),
    Match.when(
      "NotReady",
      () =>
        new CodingActionableError({
          code: "ASSET_NOT_READY",
          message: "This video is still processing; try again shortly.",
          suggestedRecovery: "Wait a minute, then call DownloadAsset again.",
        }),
    ),
    Match.when(
      "Failed",
      () =>
        new CodingActionableError({
          code: "UNSUPPORTED_MEDIA",
          message: "This video could not be processed, so there is no file to download.",
          suggestedRecovery: "Ask the user to upload the video again.",
        }),
    ),
    Match.when(
      "Skipped",
      () =>
        new CodingActionableError({
          code: "UNSUPPORTED_MEDIA",
          message: "No downloadable rendition exists for this video, so there is no file to copy.",
          suggestedRecovery: "Use ViewAsset to read its transcript and see still frames instead.",
        }),
    ),
    Match.when(
      "Unavailable",
      () =>
        new CodingActionableError({
          code: "ENVIRONMENT_UNAVAILABLE",
          message: "The processed video could not be fetched right now.",
          suggestedRecovery: "Try again shortly.",
        }),
    ),
    Match.exhaustive,
  );

const readAssetFile = Effect.fn("ai.readAssetFile")(function* (asset: AccessibleAsset) {
  if (assetKind(asset.mimeType) === "video") {
    const video = yield* chooseVideoDownloadSource({
      asset,
      maxBytes: MAX_PUBLISHED_FILE_BYTES,
    }).pipe(Effect.catchTag("VideoDownloadError", (error) => videoDownloadFailure(error)));

    return {
      bytes: video.bytes,
      fileName: video.fileName,
      video: { source: video.source, durationMs: video.durationMs },
    };
  }
  if (asset.fileSize > MAX_PUBLISHED_FILE_BYTES) return yield* tooLarge();

  const bytes = yield* readUploadBytes(asset);

  return { bytes, fileName: asset.fileName, video: null };
});

export const DownloadAssetLive = Effect.fn("ai.DownloadAssetLive")(function* (
  input: Tool.Parameters<typeof DownloadAsset>,
) {
  const workspace = yield* CodingWorkspace;

  const asset = yield* loadAccessibleAsset(input.assetId).pipe(
    Effect.catchTag("AssetNotFoundError", () =>
      Effect.fail(
        new CodingActionableError({
          code: "ASSET_NOT_FOUND",
          message: "No accessible attachment has that asset ID.",
          suggestedRecovery:
            "Use an asset ID from an asset:ID marker in a message or from an attachments list.",
        }),
      ),
    ),
  );
  const file = yield* readAssetFile(asset);
  const located = yield* workspace.filePath({
    path:
      input.path ?? `${ASSET_DOWNLOAD_DIRECTORY}/${asset.id}-${safeAssetFileName(file.fileName)}`,
  });
  const parent = located.absolute.slice(0, located.absolute.lastIndexOf("/"));

  yield* Effect.all([
    located.sandbox.executeCommand({ command: `mkdir -p -- ${shellQuote(parent)}` }),
    located.sandbox.writeFiles([{ path: located.absolute, content: file.bytes }]),
  ]).pipe(environmentFailure("copy an attachment into the sandbox"));

  const mediaCategory = assetKind(asset.mimeType);

  yield* Effect.annotateCurrentSpan({
    "asset.media_category": mediaCategory,
    "asset.source": file.video?.source ?? "upload",
  });

  const result = { path: located.display, bytes: file.bytes.byteLength, mediaCategory };

  if (file.video === null) return result;
  if (file.video.durationMs === null) return { ...result, source: file.video.source };

  return { ...result, source: file.video.source, durationMs: file.video.durationMs };
});

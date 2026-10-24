import type { Tool } from "@effect/ai";
import type { DownloadAsset } from "./tools";
import { PrismaService } from "@reintersect/database";
import { hasRenderedPages } from "@reintersect/effect/imageVariants";
import { Array, Effect, Match, Option } from "effect";
import { type AccessibleAsset, loadAccessibleAsset } from "#assets/accessibleAsset";
import { assetKind, assetMediaCategory } from "#assets/assetDocument";
import { readUploadBytes } from "#assets/readUploadBytes";
import { chooseVideoDownloadSource, type VideoDownloadError } from "#assets/videoDownloadSource";
import { CodingWorkspace } from "#services/codingWorkspace";
import { loadAttachmentText } from "#services/codingWorkspaceAttachmentText";
import { environmentFailure, shellQuote } from "#services/codingWorkspaceHelpers";
import { MAX_PUBLISHED_FILE_BYTES } from "#services/codingWorkspacePublish";
import { PageRender } from "#services/pageRender";
import { CodingActionableError } from "./errors";

const ASSET_DOWNLOAD_DIRECTORY = "/reintersect/sandbox/assets";
const MAX_DOWNLOADED_PAGES = 12;
const NO_PAGE_IMAGES_NOTE = "This file type has no page images; the file was copied without them.";
const PAGE_IMAGES_UNAVAILABLE_NOTE =
  "Page images are not available here; the file and its extracted text were copied without them.";

const safeAssetFileName = (fileName: string) =>
  fileName
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120) || "file";

const pageFileName = (page: number) => `${String(page + 1).padStart(2, "0")}.jpg`;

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

const renderPages = Effect.fn("ai.DownloadAsset.renderPages")(function* (asset: AccessibleAsset) {
  const db = yield* PrismaService;
  const pageRender = yield* Effect.serviceOption(PageRender);

  if (Option.isNone(pageRender)) return Option.none();

  const file = yield* db.fileUpload.findUnique({
    where: { id: asset.id },
    select: { pageCount: true },
  });
  const count = Math.min(file?.pageCount ?? MAX_DOWNLOADED_PAGES, MAX_DOWNLOADED_PAGES);
  const pages = count < 1 ? [] : Array.range(0, count - 1);
  const rendered = yield* Effect.forEach(
    pages,
    (page) =>
      pageRender.value.ensurePageRender({ fileUploadId: asset.id, page }).pipe(
        Effect.map((image) => Option.some({ page, bytes: image.bytes })),
        Effect.catchTags({
          PageOutOfRangeError: () => Effect.succeed(Option.none()),
          PageRenderUnsupportedError: () => Effect.succeed(Option.none()),
          PageRenderFileNotFoundError: () => Effect.succeed(Option.none()),
        }),
      ),
    { concurrency: 2 },
  );

  return Option.some(Array.getSomes(rendered));
});

const videoFields = (video: {
  readonly source: "mux" | "r2";
  readonly durationMs: number | null;
}) =>
  video.durationMs === null
    ? { source: video.source }
    : { source: video.source, durationMs: video.durationMs };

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
            "Use an asset ID from a tag's assetId or attachmentId, an asset:ID marker, or an attachments list.",
        }),
      ),
    ),
  );
  const file = yield* readAssetFile(asset);
  const mediaCategory = assetMediaCategory(asset);
  const text = yield* loadAttachmentText(asset).pipe(
    environmentFailure("read the attachment's extracted text"),
  );
  const renderable = mediaCategory !== "video" && hasRenderedPages(mediaCategory);
  const rendered = yield* Effect.if(input.withPages === true && renderable, {
    onTrue: () => renderPages(asset),
    onFalse: () => Effect.succeed(Option.some([])),
  }).pipe(environmentFailure("render the attachment's pages"));
  const pages = Option.getOrElse(rendered, () => []);
  const note = Match.value({
    requested: input.withPages === true,
    renderable,
    available: Option.isSome(rendered),
  }).pipe(
    Match.when({ requested: false }, () => Option.none<string>()),
    Match.when({ renderable: false }, () => Option.some(NO_PAGE_IMAGES_NOTE)),
    Match.when({ available: false }, () => Option.some(PAGE_IMAGES_UNAVAILABLE_NOTE)),
    Match.orElse(() => Option.none<string>()),
  );
  const located = yield* workspace.filePath({
    path:
      input.path ?? `${ASSET_DOWNLOAD_DIRECTORY}/${asset.id}-${safeAssetFileName(file.fileName)}`,
  });
  const parent = located.absolute.slice(0, located.absolute.lastIndexOf("/"));
  const pagesDirectory = `${located.absolute}.pages`;
  const directories = pages.length === 0 ? [parent] : [parent, pagesDirectory];

  yield* located.sandbox
    .executeCommand({ command: `mkdir -p -- ${directories.map(shellQuote).join(" ")}` })
    .pipe(environmentFailure("copy an attachment into the sandbox"));
  yield* located.sandbox
    .writeFiles([
      { path: located.absolute, content: file.bytes },
      ...Option.match(text, {
        onNone: () => [],
        onSome: (content) => [{ path: `${located.absolute}.txt`, content }],
      }),
      ...pages.map((page) => ({
        path: `${pagesDirectory}/${pageFileName(page.page)}`,
        content: page.bytes,
      })),
    ])
    .pipe(environmentFailure("copy an attachment into the sandbox"));

  yield* Effect.annotateCurrentSpan({
    "asset.media_category": mediaCategory,
    "asset.source": file.video?.source ?? "upload",
    "asset.pages_written": pages.length,
    "asset.text_written": Option.isSome(text),
  });

  return {
    path: located.display,
    bytes: file.bytes.byteLength,
    mediaCategory,
    ...Option.match(text, {
      onNone: () => ({}),
      onSome: () => ({ textPath: `${located.display}.txt` }),
    }),
    ...(pages.length === 0
      ? {}
      : { pagePaths: pages.map((page) => `${located.display}.pages/${pageFileName(page.page)}`) }),
    ...Option.match(note, {
      onNone: () => ({}),
      onSome: (value) => ({ note: value }),
    }),
    ...(file.video === null ? {} : videoFields(file.video)),
  };
});

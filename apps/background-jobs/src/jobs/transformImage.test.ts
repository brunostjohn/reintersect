import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { DeleteFilesOptions, ImageProbe } from "@reintersect/effect/services";
import type {
  CompleteFileTransformOptions,
  FileTransformRecord,
  PosterFrameSource,
  ScheduleEmojiCaptionOptions,
  StampCustomEmojiImageOptions,
  StampEntityImageOptions,
  StampWebImageOptions,
  TransformImageCapabilities,
  TransformImageDatabase,
  UploadObjectRef,
  WebImageRecord,
} from "#jobs/transformImage/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  ImageProbeCause,
  ImageTransformError,
  MissingObjectCause,
  S3Error,
} from "@reintersect/effect/errors";
import {
  allEntityVariantKeys,
  allLinkVariantKeys,
  cdnPrefixesForStage,
  LADDER_REVISION,
  VARIANT_CACHE_CONTROL,
} from "@reintersect/effect/imageVariants";
import { ImageTransform } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Option, Ref, Schema } from "effect";
import { strToU8, zipSync } from "fflate";
import { vi } from "vitest";
import { DERIVATION_MAX_BYTES } from "#assets/limits";
import {
  PdfRenderError,
  type RenderedPdfPageImage,
  renderPdfPages,
  renderPdfSourceImage,
} from "#assets/pdfRender";
import { AssetRuntimeUnavailableError } from "#assets/runtimeCheck";
import { AddJobError } from "#exports/errors/index";
import { TransformImage } from "#jobs/transformImage";
import { makeTransformImageDatabase } from "#jobs/transformImage/database";
import { runTransformImage } from "#jobs/transformImage/run";
import { TransformTargetSchema, transformDeduplicationId } from "#jobs/transformImage/types";
import { jobs } from "#jobsList";
import { CustomEmojiCaptionScheduler } from "#services/customEmojiCaptionScheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { VideoMedia, VideoMediaError } from "#services/videoMedia";

vi.mock("#assets/pdfRender", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#assets/pdfRender")>()),
  renderPdfSourceImage: vi.fn(),
  renderPdfPages: vi.fn(),
}));

const STILL_PROBE: ImageProbe = {
  animated: false,
  format: "png",
  height: 1000,
  pages: 1,
  width: 2000,
};

const SMALL_PROBE: ImageProbe = { ...STILL_PROBE, height: 250, width: 500 };

const ANIMATED_PROBE: ImageProbe = { ...STILL_PROBE, animated: true, format: "gif", pages: 12 };

const ORG_ID = "org-1";

const VARIANT_PREFIX = `${ORG_ID}/variants/file-1/`;

const UPLOADED_FILE: FileTransformRecord = {
  bucket: "reintersect-agent-uploads-test",
  fileName: "chart.png",
  fileSize: 1024,
  id: "file-1",
  member: { organizationId: ORG_ID },
  mimeType: "image/png",
  objectUrl: "agent/file-1.png",
  status: "Uploaded",
  videoAsset: null,
  width: null,
};

const PDF_FILE: FileTransformRecord = {
  ...UPLOADED_FILE,
  fileName: "report.pdf",
  mimeType: "application/pdf",
  objectUrl: "agent/file-1.pdf",
};

const IWORK_FILE: FileTransformRecord = {
  ...UPLOADED_FILE,
  fileName: "Plan.pages",
  mimeType: "",
  objectUrl: "agent/file-1.pages",
};

const PREVIEW_PDF = strToU8("%PDF-1.7 preview");

const sourcePage = (pageCount: number): RenderedPdfPageImage => ({
  page: 0,
  png: RENDERED_PNG,
  width: 2000,
  height: 1000,
  pageCount,
});

const renderedPages = (pages: ReadonlyArray<number>, pageCount = 12) =>
  Array.map(
    pages,
    (page): RenderedPdfPageImage => ({
      page,
      png: RENDERED_PNG,
      width: 1086,
      height: 1536,
      pageCount,
    }),
  );

const UPLOADED_BYTES = new Uint8Array([1, 2, 3]);

const RENDERED_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

const READY_VIDEO_FILE: FileTransformRecord = {
  ...UPLOADED_FILE,
  fileSize: DERIVATION_MAX_BYTES * 4,
  mimeType: "video/mp4",
  objectUrl: "agent/file-1.mp4",
  videoAsset: { durationMs: 60_000, playbackId: "playback-1", status: "Ready" },
};

const FRAME_PROBE: ImageProbe = {
  animated: false,
  format: "jpeg",
  height: 1080,
  pages: 1,
  width: 1920,
};

const FILE_TARGET = { _tag: "file", fileUploadId: "file-1" } as const;
const USER_TARGET = { _tag: "user", id: "user-1" } as const;
const ORG_TARGET = { _tag: "org", id: "org-1" } as const;
const TEAM_TARGET = { _tag: "team", id: "team-1" } as const;
const EMOJI_TARGET = { _tag: "emoji", id: "emoji-1" } as const;

const EMOJI_IMAGE = "customEmoji/emoji-1/abc.png";

const FIXTURE_COLOUR_MAP: EmojiColourMap = {
  backgroundStyle: ["#18308c", "#a01830"],
  textStyle: "#fefefe",
  borderStyleReacted: ["#a01830", "#18308c"],
  borderStyleUnreacted: ["#c81e3aa0", "#1e3caea0"],
};

const LINK_TARGET = { _tag: "link", webPageId: "page-1" } as const;
const FAVICON_TARGET = { _tag: "favicon", faviconId: "favicon-1" } as const;

const LINK_IMAGE_KEY = "web/pages/page-1/0123456789abcdef";
const FAVICON_KEY = "web/favicons/favicon-1/fedcba9876543210";

const FAVICON_PROBE: ImageProbe = { ...STILL_PROBE, height: 64, width: 64 };

const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";

interface RecordedUpload {
  readonly bucket: string | undefined;
  readonly cacheControl: string | undefined;
  readonly contentType: string | undefined;
  readonly key: string;
}

interface MakeHarnessOptions {
  readonly captionEnqueueFails?: boolean;
  readonly colourMap?: Effect.Effect<Option.Option<EmojiColourMap>, ImageTransformError>;
  readonly completeMatches?: number;
  readonly entityImage?: string;
  readonly file?: FileTransformRecord;
  readonly missingObject?: boolean;
  readonly posterFrameFailure?: boolean;
  readonly probe?: ImageProbe;
  readonly probeFailure?: boolean;
  readonly scheduleFailure?: boolean;
  readonly uploadedBytes?: Uint8Array;
  readonly stampMatches?: number;
  readonly webImage?: WebImageRecord;
}

const makeHarness = Effect.fn("TransformImageJob.test.makeHarness")(function* ({
  captionEnqueueFails = false,
  colourMap = Effect.succeed(Option.some(FIXTURE_COLOUR_MAP)),
  completeMatches = 1,
  entityImage,
  file,
  missingObject = false,
  posterFrameFailure = false,
  probe = STILL_PROBE,
  probeFailure = false,
  scheduleFailure = false,
  uploadedBytes = UPLOADED_BYTES,
  stampMatches = 1,
  webImage,
}: MakeHarnessOptions) {
  const captionSchedules = yield* Ref.make<ReadonlyArray<ScheduleEmojiCaptionOptions>>([]);
  const colourSources = yield* Ref.make<ReadonlyArray<Uint8Array>>([]);
  const completions = yield* Ref.make<ReadonlyArray<CompleteFileTransformOptions>>([]);
  const deletions = yield* Ref.make<ReadonlyArray<DeleteFilesOptions>>([]);
  const emojiStamps = yield* Ref.make<ReadonlyArray<StampCustomEmojiImageOptions>>([]);
  const probedSources = yield* Ref.make<ReadonlyArray<Uint8Array>>([]);
  const posterFrames = yield* Ref.make<ReadonlyArray<PosterFrameSource>>([]);
  const reads = yield* Ref.make<ReadonlyArray<UploadObjectRef>>([]);
  const renders = yield* Ref.make<ReadonlyArray<string>>([]);
  const scheduledSyncs = yield* Ref.make<ReadonlyArray<string>>([]);
  const skips = yield* Ref.make<ReadonlyArray<string>>([]);
  const stamps = yield* Ref.make<ReadonlyArray<StampEntityImageOptions>>([]);
  const uploads = yield* Ref.make<ReadonlyArray<RecordedUpload>>([]);
  const webStamps = yield* Ref.make<ReadonlyArray<StampWebImageOptions>>([]);

  const database = {
    loadFileUpload: () => Effect.succeed(Option.fromNullable(file)),
    skipFileTransform: (fileUploadId) =>
      Ref.update(skips, Array.append(fileUploadId)).pipe(Effect.as(1)),
    completeFileTransform: (options) =>
      Ref.update(completions, Array.append(options)).pipe(Effect.as(completeMatches)),
    loadEntityImage: () => Effect.succeed(Option.fromNullable(entityImage)),
    stampEntityImage: (options) =>
      Ref.update(stamps, Array.append(options)).pipe(Effect.as(stampMatches)),
    stampCustomEmojiImage: (options) =>
      Ref.update(emojiStamps, Array.append(options)).pipe(Effect.as(stampMatches)),
    loadWebImage: () => Effect.succeed(Option.fromNullable(webImage)),
    stampWebImage: (options) =>
      Ref.update(webStamps, Array.append(options)).pipe(Effect.as(stampMatches)),
  } satisfies TransformImageDatabase;

  const capabilities = {
    cdnPrefixes: cdnPrefixesForStage("production"),
    database,
    read: (object) =>
      Ref.update(reads, Array.append({ bucket: object.bucket, objectUrl: object.objectUrl })).pipe(
        Effect.zipRight(
          missingObject
            ? Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }))
            : Effect.succeed(uploadedBytes),
        ),
      ),
    readPosterFrame: (source) =>
      Ref.update(posterFrames, Array.append(source)).pipe(
        Effect.zipRight(
          posterFrameFailure
            ? Effect.fail(new VideoMediaError({ reason: "Timeout", message: "timeout" }))
            : Effect.succeed(new Uint8Array([4, 5, 6])),
        ),
      ),
    upload: ({ bucket, cacheControl, contentType, key }) =>
      Ref.update(uploads, Array.append({ bucket, cacheControl, contentType, key })),
    deleteKeys: (options) => Ref.update(deletions, Array.append(options)),
    probe: (source) =>
      Ref.update(probedSources, Array.append(source)).pipe(
        Effect.zipRight(
          probeFailure
            ? Effect.fail(
                new ImageTransformError({
                  cause: new ImageProbeCause({ originalError: Option.none() }),
                }),
              )
            : Effect.succeed(probe),
        ),
      ),
    render: ({ animated, fit, format, width }) =>
      Ref.update(
        renders,
        Array.append(
          `${format}:${width}${animated ? ":animated" : ""}${fit === "inside" ? ":inside" : ""}`,
        ),
      ).pipe(
        Effect.as({
          animated,
          byteLength: 1,
          contentType: `image/${format}`,
          data: new Uint8Array([width % 256]),
          format,
          height: Math.round(width / 2),
          width,
        }),
      ),
    encodeBlurhash: () => Effect.succeed(BLURHASH),
    colourMap: (source) =>
      Ref.update(colourSources, Array.append(source)).pipe(Effect.zipRight(colourMap)),
    scheduleEmojiCaption: (options) =>
      Ref.update(captionSchedules, Array.append(options)).pipe(
        Effect.zipRight(
          captionEnqueueFails
            ? Effect.fail(
                new AddJobError({ jobId: "caption-custom-emoji", originalError: Option.none() }),
              )
            : Effect.void,
        ),
      ),
    scheduleAssetSync: (fileUploadId) =>
      Ref.update(scheduledSyncs, Array.append(fileUploadId)).pipe(
        Effect.zipRight(
          scheduleFailure
            ? Effect.fail(
                new AddJobError({
                  jobId: "sync-asset-to-meilisearch",
                  originalError: Option.none(),
                }),
              )
            : Effect.void,
        ),
      ),
  } satisfies TransformImageCapabilities;

  return {
    capabilities,
    captionSchedules: Ref.get(captionSchedules),
    colourSources: Ref.get(colourSources),
    completions: Ref.get(completions),
    deletions: Ref.get(deletions),
    emojiStamps: Ref.get(emojiStamps),
    probedSources: Ref.get(probedSources),
    posterFrames: Ref.get(posterFrames),
    reads: Ref.get(reads),
    renders: Ref.get(renders),
    scheduledSyncs: Ref.get(scheduledSyncs),
    skips: Ref.get(skips),
    stamps: Ref.get(stamps),
    uploads: Ref.get(uploads),
    webStamps: Ref.get(webStamps),
  };
});

const uploadKeys = (uploads: ReadonlyArray<RecordedUpload>) => Array.map(uploads, ({ key }) => key);

describe("transform image file targets", () => {
  it.effect("renders the still attachment ladder into org-prefixed aphrodite keys", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      const uploads = yield* harness.uploads;

      expect(yield* harness.reads).toEqual([
        { bucket: "reintersect-agent-uploads-test", objectUrl: "agent/file-1.png" },
      ]);
      expect(yield* harness.renders).toEqual([
        "avif:320",
        "webp:320",
        "avif:768",
        "webp:768",
        "avif:1536",
        "webp:1536",
        "avif:2000",
        "webp:2000",
        "jpeg:1536",
        "jpeg:2000",
      ]);
      expect(uploadKeys(uploads)).toEqual([
        `${VARIANT_PREFIX}w320.avif`,
        `${VARIANT_PREFIX}w320.webp`,
        `${VARIANT_PREFIX}w768.avif`,
        `${VARIANT_PREFIX}w768.webp`,
        `${VARIANT_PREFIX}w1536.avif`,
        `${VARIANT_PREFIX}w1536.webp`,
        `${VARIANT_PREFIX}w2000.avif`,
        `${VARIANT_PREFIX}w2000.webp`,
        `${VARIANT_PREFIX}w1536.jpeg`,
        `${VARIANT_PREFIX}w2000.jpeg`,
      ]);
      expect(Array.dedupe(Array.map(uploads, ({ bucket }) => bucket))).toEqual(["aphrodite"]);
      expect(Array.dedupe(Array.map(uploads, ({ cacheControl }) => cacheControl))).toEqual([
        VARIANT_CACHE_CONTROL,
      ]);
      expect(uploads[0]?.contentType).toBe("image/avif");
      expect(yield* harness.completions).toEqual([
        {
          fileId: "file-1",
          width: 2000,
          height: 1000,
          blurhash: BLURHASH,
          imageAnimated: false,
          transformedAt: new Date(0),
        },
      ]);
      expect(yield* harness.skips).toEqual([]);
      expect(yield* harness.scheduledSyncs).toEqual([]);
    }),
  );

  it.effect("renders animated webp rungs and a still jpeg poster for animated sources", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE, probe: ANIMATED_PROBE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.renders).toEqual([
        "webp:320:animated",
        "webp:768:animated",
        "webp:1536:animated",
        "webp:2000:animated",
        "jpeg:1536",
        "jpeg:2000",
      ]);
      expect(Array.map(yield* harness.completions, ({ imageAnimated }) => imageAnimated)).toEqual([
        true,
      ]);
    }),
  );

  it.effect("renders only the source-width rungs for a small source", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE, probe: SMALL_PROBE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.renders).toEqual([
        "avif:320",
        "webp:320",
        "avif:500",
        "webp:500",
        "jpeg:500",
      ]);
    }),
  );

  it.effect("skips a source over the size cap without reading it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        file: { ...UPLOADED_FILE, fileSize: DERIVATION_MAX_BYTES + 1 },
      });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.reads).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
    }),
  );

  it.effect("skips an unsupported document without reading it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        file: {
          ...UPLOADED_FILE,
          fileName: "notes.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
      });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.reads).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
    }),
  );

  it.effect("skips a non-raster image without reading it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        file: { ...UPLOADED_FILE, fileName: "logo.svg", mimeType: "image/svg+xml" },
      });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.reads).toEqual([]);
    }),
  );

  it.effect("skips an undecodable upload after reading it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE, probeFailure: true });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.reads).toHaveLength(1);
      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
    }),
  );

  it.effect("fails without writing when the object is missing so the job retries", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE, missingObject: true });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: FILE_TARGET }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) })),
      );
      expect(yield* harness.skips).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
    }),
  );

  it.effect("succeeds when the guarded completion matches no row", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE, completeMatches: 0 });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: FILE_TARGET }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* harness.completions).toHaveLength(1);
    }),
  );

  it.effect("leaves missing and not-yet-uploaded rows untouched", () =>
    Effect.gen(function* () {
      const missing = yield* makeHarness({});
      const pending = yield* makeHarness({ file: { ...UPLOADED_FILE, status: "Pending" } });

      yield* runTransformImage({ ...missing.capabilities, target: FILE_TARGET });
      yield* runTransformImage({ ...pending.capabilities, target: FILE_TARGET });

      expect([...(yield* missing.skips), ...(yield* pending.skips)]).toEqual([]);
      expect([...(yield* missing.reads), ...(yield* pending.reads)]).toEqual([]);
    }),
  );
});

describe("transform image pdf targets", () => {
  const renderPdf = vi.mocked(renderPdfSourceImage);
  const renderPages = vi.mocked(renderPdfPages);

  it.effect("renders the ladder from page one and records the page count", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(Effect.succeed(sourcePage(2)));
      renderPages.mockReturnValueOnce(Effect.succeed(renderedPages([1], 2)));
      const harness = yield* makeHarness({ file: PDF_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(renderPdf).toHaveBeenLastCalledWith(UPLOADED_BYTES);
      expect(yield* harness.reads).toEqual([
        { bucket: "reintersect-agent-uploads-test", objectUrl: "agent/file-1.pdf" },
      ]);
      expect(yield* harness.probedSources).toEqual([RENDERED_PNG]);
      expect(yield* harness.renders).toEqual([
        "avif:320",
        "webp:320",
        "avif:768",
        "webp:768",
        "avif:1536",
        "webp:1536",
        "avif:2000",
        "webp:2000",
        "jpeg:1536",
        "jpeg:2000",
        "webp:320:inside",
        "jpeg:1536:inside",
      ]);
      expect(uploadKeys(yield* harness.uploads)).toContain(`${VARIANT_PREFIX}w320.avif`);
      expect(uploadKeys(yield* harness.uploads)).toContain(`${VARIANT_PREFIX}p1/w1536.jpeg`);
      expect(yield* harness.completions).toEqual([
        {
          fileId: "file-1",
          width: 2000,
          height: 1000,
          blurhash: BLURHASH,
          imageAnimated: false,
          pageCount: 2,
          renderedPageCount: 2,
          transformedAt: new Date(0),
        },
      ]);
      expect(yield* harness.scheduledSyncs).toEqual(["file-1"]);
      expect(yield* harness.skips).toEqual([]);
    }),
  );

  it.effect("renders later pages up to the cap into page-keyed variants", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(Effect.succeed(sourcePage(40)));
      renderPages.mockReturnValueOnce(Effect.succeed(renderedPages(Array.range(1, 11), 40)));
      const harness = yield* makeHarness({ file: PDF_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(renderPages).toHaveBeenLastCalledWith({
        bytes: UPLOADED_BYTES,
        pages: Array.range(1, 11),
        maxWidth: 1536,
      });
      expect(uploadKeys(yield* harness.uploads)).toEqual(
        expect.arrayContaining([
          `${VARIANT_PREFIX}p1/w320.webp`,
          `${VARIANT_PREFIX}p11/w1536.jpeg`,
        ]),
      );
      expect(Array.map(yield* harness.completions, (row) => row.renderedPageCount)).toEqual([12]);
    }),
  );

  it.effect("records only the page-one render when later pages cannot be rendered", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(Effect.succeed(sourcePage(3)));
      renderPages.mockReturnValueOnce(
        Effect.fail(new PdfRenderError({ message: "Could not render a PDF page" })),
      );
      const harness = yield* makeHarness({ file: PDF_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(Array.map(yield* harness.completions, (row) => row.renderedPageCount)).toEqual([1]);
      expect(yield* harness.skips).toEqual([]);
    }),
  );

  it.effect("renders an iWork file from its QuickLook preview PDF", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(Effect.succeed(sourcePage(1)));
      const harness = yield* makeHarness({
        file: IWORK_FILE,
        uploadedBytes: zipSync({ "QuickLook/Preview.pdf": PREVIEW_PDF }),
      });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(renderPdf).toHaveBeenLastCalledWith(PREVIEW_PDF);
      expect(Array.map(yield* harness.completions, (row) => row.renderedPageCount)).toEqual([1]);
      expect(yield* harness.scheduledSyncs).toEqual(["file-1"]);
    }),
  );

  it.effect("skips an iWork file without a preview PDF", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: IWORK_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.completions).toEqual([]);
    }),
  );

  it.effect("keeps the completed transform when the asset sync cannot be scheduled", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(Effect.succeed(sourcePage(1)));
      const harness = yield* makeHarness({ file: PDF_FILE, scheduleFailure: true });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: FILE_TARGET }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* harness.completions).toHaveLength(1);
      expect(yield* harness.scheduledSyncs).toEqual(["file-1"]);
    }),
  );

  it.effect("skips an undecodable PDF without rendering variants", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(
        Effect.fail(new PdfRenderError({ message: "Could not open the PDF" })),
      );
      const harness = yield* makeHarness({ file: PDF_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.skips).toEqual(["file-1"]);
      expect(yield* harness.probedSources).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
      expect(yield* harness.scheduledSyncs).toEqual([]);
    }),
  );

  it.effect("fails the job without writing when pdfium is unavailable", () =>
    Effect.gen(function* () {
      renderPdf.mockReturnValueOnce(
        Effect.fail(new AssetRuntimeUnavailableError({ module: "pdfium" })),
      );
      const harness = yield* makeHarness({ file: PDF_FILE });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: FILE_TARGET }),
      );

      expect(exit).toStrictEqual(Exit.fail(new AssetRuntimeUnavailableError({ module: "pdfium" })));
      expect(yield* harness.skips).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
      expect(yield* harness.scheduledSyncs).toEqual([]);
    }),
  );

  it.effect("never schedules an asset sync for a raster upload", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: UPLOADED_FILE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.completions).toHaveLength(1);
      expect(yield* harness.scheduledSyncs).toEqual([]);
    }),
  );
});

describe("transform image video poster targets", () => {
  it.effect("renders the attachment ladder from a ready video's poster frame", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: READY_VIDEO_FILE, probe: FRAME_PROBE });

      yield* runTransformImage({ ...harness.capabilities, target: FILE_TARGET });

      expect(yield* harness.posterFrames).toEqual([
        { durationMs: 60_000, playbackId: "playback-1" },
      ]);
      expect(yield* harness.reads).toEqual([]);
      expect(yield* harness.renders).toEqual([
        "avif:320",
        "webp:320",
        "avif:768",
        "webp:768",
        "avif:1536",
        "webp:1536",
        "avif:1920",
        "webp:1920",
        "jpeg:1536",
        "jpeg:1920",
      ]);
      expect(uploadKeys(yield* harness.uploads)).toContain(`${VARIANT_PREFIX}w1920.jpeg`);
      expect(yield* harness.completions).toEqual([
        {
          fileId: "file-1",
          width: 1920,
          height: 1080,
          blurhash: BLURHASH,
          imageAnimated: false,
          transformedAt: new Date(0),
        },
      ]);
      expect(yield* harness.skips).toEqual([]);
      expect(yield* harness.scheduledSyncs).toEqual(["file-1"]);
    }),
  );

  it.effect("leaves a video that is not ready pending without rendering", () =>
    Effect.gen(function* () {
      const preparing = yield* makeHarness({
        file: {
          ...READY_VIDEO_FILE,
          videoAsset: { durationMs: null, playbackId: null, status: "Preparing" },
        },
      });
      const unlinked = yield* makeHarness({ file: { ...READY_VIDEO_FILE, videoAsset: null } });

      yield* runTransformImage({ ...preparing.capabilities, target: FILE_TARGET });
      yield* runTransformImage({ ...unlinked.capabilities, target: FILE_TARGET });

      expect([...(yield* preparing.posterFrames), ...(yield* unlinked.posterFrames)]).toEqual([]);
      expect([...(yield* preparing.renders), ...(yield* unlinked.renders)]).toEqual([]);
      expect([...(yield* preparing.skips), ...(yield* unlinked.skips)]).toEqual([]);
      expect([...(yield* preparing.completions), ...(yield* unlinked.completions)]).toEqual([]);
    }),
  );

  it.effect("fails without writing when the poster frame fetch fails so the job retries", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ file: READY_VIDEO_FILE, posterFrameFailure: true });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: FILE_TARGET }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new VideoMediaError({ reason: "Timeout", message: "timeout" })),
      );
      expect(yield* harness.skips).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.completions).toEqual([]);
    }),
  );
});

describe("transform image entity targets", () => {
  it.effect("renders member banners with the banner ladder and cleans up only owned variants", () =>
    Effect.gen(function* () {
      const image = "member-1/profile-banner/new";
      const target = {
        _tag: "member-banner",
        id: "member-1",
        previousImageKey: "member-1/profile-banner/old",
      } as const;
      const harness = yield* makeHarness({ entityImage: image });

      yield* runTransformImage({ ...harness.capabilities, target });

      expect(yield* harness.reads).toEqual([{ bucket: "aphrodite", objectUrl: image }]);
      expect(uploadKeys(yield* harness.uploads)).toEqual(allEntityVariantKeys(image, "banner"));
      expect(yield* harness.stamps).toEqual([
        { expectedImage: image, target, transformedAt: expect.any(Date) },
      ]);
      expect(yield* harness.deletions).toEqual([
        { bucket: "aphrodite", keys: allEntityVariantKeys(target.previousImageKey, "banner") },
      ]);
    }),
  );

  it.effect("renders custom app stream avatars using the avatar ladder in apollo", () =>
    Effect.gen(function* () {
      const image = "team-1/app-stream/stream-1/new.png";
      const target = {
        _tag: "app-stream",
        id: "stream-1",
        previousImageKey: "team-1/app-stream/stream-1/old.png",
      } as const;
      const harness = yield* makeHarness({ entityImage: image });

      yield* runTransformImage({ ...harness.capabilities, target });

      expect(yield* harness.reads).toEqual([{ bucket: "apollo", objectUrl: image }]);
      expect(uploadKeys(yield* harness.uploads)).toEqual(allEntityVariantKeys(image, "avatar"));
      expect(yield* harness.stamps).toEqual([
        { expectedImage: image, target, transformedAt: expect.any(Date) },
      ]);
      expect(yield* harness.deletions).toEqual([
        { bucket: "apollo", keys: allEntityVariantKeys(target.previousImageKey, "avatar") },
      ]);
    }),
  );

  it.effect("never stamps a member banner or app stream avatar before all uploads succeed", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [
          { _tag: "member-banner", id: "member-1" } as const,
          { _tag: "app-stream", id: "stream-1" } as const,
        ],
        (target) =>
          Effect.gen(function* () {
            const harness = yield* makeHarness({ entityImage: "original.png" });
            const exit = yield* Effect.exit(
              runTransformImage({
                ...harness.capabilities,
                upload: () =>
                  Effect.fail(
                    new S3Error({
                      cause: new MissingObjectCause({ message: "variant upload failed" }),
                    }),
                  ),
                target,
              }),
            );

            expect(Exit.isFailure(exit)).toBe(true);
            expect(yield* harness.stamps).toEqual([]);
            expect(yield* harness.deletions).toEqual([]);
          }),
      );
    }),
  );

  it.effect("does not delete another member or stream's variants on replacement", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        [
          {
            _tag: "member-banner",
            id: "member-1",
            previousImageKey: "member-2/profile-banner/old",
          } as const,
          {
            _tag: "app-stream",
            id: "stream-1",
            previousImageKey: "team-1/app-stream/stream-2/old.png",
          } as const,
        ],
        (target) =>
          Effect.gen(function* () {
            const harness = yield* makeHarness({ entityImage: "new.png" });

            yield* runTransformImage({ ...harness.capabilities, target });

            expect(yield* harness.deletions).toEqual([]);
          }),
      );
    }),
  );

  it.effect("renders an app icon with the avatar ladder beside the original in apollo", () =>
    Effect.gen(function* () {
      const image = `appIcons/app-1/code/${"a".repeat(64)}.png`;
      const target = {
        _tag: "app",
        id: "app-1",
        previousImageKey: "appIcons/app-1/settings.png",
      } as const;
      const harness = yield* makeHarness({ entityImage: image });

      yield* runTransformImage({ ...harness.capabilities, target });

      expect(yield* harness.reads).toEqual([{ bucket: "apollo", objectUrl: image }]);
      expect(uploadKeys(yield* harness.uploads)).toEqual(allEntityVariantKeys(image, "avatar"));
      expect(yield* harness.stamps).toEqual([
        { expectedImage: image, target, transformedAt: expect.any(Date) },
      ]);
      expect(yield* harness.deletions).toEqual([
        { bucket: "apollo", keys: allEntityVariantKeys(target.previousImageKey, "avatar") },
      ]);
    }),
  );

  it.effect("keeps code icon ladders and other apps' ladders when an app icon changes", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "appIcons/app-1/settings.png" });

      yield* Effect.forEach(
        [
          `appIcons/app-1/code/${"b".repeat(64)}.png`,
          "appIcons/app-2/settings.png",
          "appIcons/app-10/settings.png",
        ],
        (previousImageKey) =>
          runTransformImage({
            ...harness.capabilities,
            target: { _tag: "app", id: "app-1", previousImageKey },
          }),
      );

      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("renders a user avatar from apollo and stamps the exact stored value", () =>
    Effect.gen(function* () {
      const stored = "https://apollo.cdn.reintersect.com/avatars/user-1.png";
      const harness = yield* makeHarness({ entityImage: stored });

      yield* runTransformImage({ ...harness.capabilities, target: USER_TARGET });

      const uploads = yield* harness.uploads;

      expect(yield* harness.reads).toEqual([{ bucket: "apollo", objectUrl: "avatars/user-1.png" }]);
      expect(uploadKeys(uploads)).toEqual(allEntityVariantKeys("avatars/user-1.png", "avatar"));
      expect(Array.dedupe(Array.map(uploads, ({ bucket }) => bucket))).toEqual(["apollo"]);
      expect(Array.dedupe(Array.map(uploads, ({ cacheControl }) => cacheControl))).toEqual([
        VARIANT_CACHE_CONTROL,
      ]);
      expect(yield* harness.stamps).toEqual([
        { expectedImage: stored, target: USER_TARGET, transformedAt: new Date(0) },
      ]);
      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("reads a workspace logo from apollo", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "logos/org-1.png" });

      yield* runTransformImage({ ...harness.capabilities, target: ORG_TARGET });

      expect(yield* harness.reads).toEqual([{ bucket: "apollo", objectUrl: "logos/org-1.png" }]);
    }),
  );

  it.effect("renders a circle banner into aphrodite", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "banners/team-1.png" });

      yield* runTransformImage({ ...harness.capabilities, target: TEAM_TARGET });

      const uploads = yield* harness.uploads;

      expect(yield* harness.reads).toEqual([
        { bucket: "aphrodite", objectUrl: "banners/team-1.png" },
      ]);
      expect(uploadKeys(uploads)).toEqual(allEntityVariantKeys("banners/team-1.png", "banner"));
      expect(Array.dedupe(Array.map(uploads, ({ bucket }) => bucket))).toEqual(["aphrodite"]);
    }),
  );

  it.effect("deletes the previous ladder when the image key changed", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "team-1/banner/new" });

      yield* runTransformImage({
        ...harness.capabilities,
        target: { ...TEAM_TARGET, previousImageKey: "team-1/banner/old" },
      });

      expect(yield* harness.deletions).toEqual([
        { bucket: "aphrodite", keys: allEntityVariantKeys("team-1/banner/old", "banner") },
      ]);
    }),
  );

  it.effect("deletes a previous avatar ladder under the entity's own prefix", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "userProfiles/user-1/new.png" });

      yield* runTransformImage({
        ...harness.capabilities,
        target: {
          ...USER_TARGET,
          previousImageKey: "https://apollo.cdn.reintersect.com/userProfiles/user-1/old.png",
        },
      });

      expect(yield* harness.deletions).toEqual([
        { bucket: "apollo", keys: allEntityVariantKeys("userProfiles/user-1/old.png", "avatar") },
      ]);
    }),
  );

  it.effect("never deletes a previous key outside the entity's own prefix", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "userProfiles/user-1/new.png" });

      yield* Effect.forEach(
        [
          "userProfiles/user-2/theirs.png",
          "orgProfiles/user-1/theirs.png",
          "https://apollo.cdn.reintersect.com/orgProfiles/org-9/logo.png",
        ],
        (previousImageKey) =>
          runTransformImage({
            ...harness.capabilities,
            target: { ...USER_TARGET, previousImageKey },
          }),
      );

      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("keeps the ladder when the previous key is the current key", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "avatars/user-1.png" });

      yield* runTransformImage({
        ...harness.capabilities,
        target: { ...USER_TARGET, previousImageKey: "avatars/user-1.png" },
      });

      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("skips an externally hosted entity image", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        entityImage: "https://lh3.googleusercontent.com/a/xyz",
      });

      yield* runTransformImage({ ...harness.capabilities, target: USER_TARGET });

      expect(yield* harness.reads).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.stamps).toEqual([]);
    }),
  );

  it.effect("skips an undecodable entity image without stamping it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        entityImage: "avatars/user-1.png",
        probeFailure: true,
      });

      yield* runTransformImage({ ...harness.capabilities, target: USER_TARGET });

      expect(yield* harness.reads).toHaveLength(1);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.stamps).toEqual([]);
    }),
  );

  it.effect("tolerates a stale stamp that matches no row", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "avatars/user-1.png", stampMatches: 0 });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: USER_TARGET }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* harness.stamps).toHaveLength(1);
    }),
  );
});

describe("transform image custom emoji targets", () => {
  it.effect("renders square-fitted webp rungs from apollo and stamps the colour map", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: EMOJI_IMAGE });

      yield* runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET });

      const uploads = yield* harness.uploads;

      expect(yield* harness.reads).toEqual([{ bucket: "apollo", objectUrl: EMOJI_IMAGE }]);
      expect(yield* harness.renders).toEqual([
        "webp:32:inside",
        "webp:64:inside",
        "webp:128:inside",
      ]);
      expect(uploadKeys(uploads)).toEqual([
        `${EMOJI_IMAGE}__v/w32.webp`,
        `${EMOJI_IMAGE}__v/w64.webp`,
        `${EMOJI_IMAGE}__v/w128.webp`,
      ]);
      expect(Array.dedupe(Array.map(uploads, ({ bucket }) => bucket))).toEqual(["apollo"]);
      expect(Array.dedupe(Array.map(uploads, ({ cacheControl }) => cacheControl))).toEqual([
        VARIANT_CACHE_CONTROL,
      ]);
      expect(yield* harness.colourSources).toEqual([new Uint8Array([1, 2, 3])]);
      expect(yield* harness.emojiStamps).toEqual([
        {
          id: "emoji-1",
          expectedImage: EMOJI_IMAGE,
          transformedAt: new Date(0),
          imageAnimated: false,
          colourMap: Option.some(FIXTURE_COLOUR_MAP),
        },
      ]);
      expect(yield* harness.stamps).toEqual([]);
      expect(yield* harness.captionSchedules).toEqual([{ id: "emoji-1", image: EMOJI_IMAGE }]);
    }),
  );

  it.effect("never schedules a caption for a stale emoji stamp", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: EMOJI_IMAGE, stampMatches: 0 });

      yield* runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET });

      expect(yield* harness.emojiStamps).toHaveLength(1);
      expect(yield* harness.captionSchedules).toEqual([]);
    }),
  );

  it.effect("keeps a stamped emoji when its caption cannot be enqueued", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ captionEnqueueFails: true, entityImage: EMOJI_IMAGE });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(yield* harness.emojiStamps).toHaveLength(1);
      expect(yield* harness.captionSchedules).toEqual([{ id: "emoji-1", image: EMOJI_IMAGE }]);
    }),
  );

  it.effect("renders animated webp rungs and stamps an animated source", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: EMOJI_IMAGE, probe: ANIMATED_PROBE });

      yield* runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET });

      expect(yield* harness.renders).toEqual([
        "webp:32:animated:inside",
        "webp:64:animated:inside",
        "webp:128:animated:inside",
      ]);
      expect(Array.map(yield* harness.emojiStamps, ({ imageAnimated }) => imageAnimated)).toEqual([
        true,
      ]);
    }),
  );

  it.effect("stamps without a colour map when no colours were found", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        colourMap: Effect.succeed(Option.none()),
        entityImage: EMOJI_IMAGE,
      });

      yield* runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET });

      expect(Array.map(yield* harness.emojiStamps, ({ colourMap }) => colourMap)).toEqual([
        Option.none(),
      ]);
    }),
  );

  it.effect("stamps without a colour map when colour derivation fails", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        colourMap: Effect.fail(
          new ImageTransformError({ cause: new ImageProbeCause({ originalError: Option.none() }) }),
        ),
        entityImage: EMOJI_IMAGE,
      });

      const exit = yield* Effect.exit(
        runTransformImage({ ...harness.capabilities, target: EMOJI_TARGET }),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(uploadKeys(yield* harness.uploads)).toHaveLength(3);
      expect(Array.map(yield* harness.emojiStamps, ({ colourMap }) => colourMap)).toEqual([
        Option.none(),
      ]);
    }),
  );

  it.effect("never derives colours for avatars, logos or banners", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ entityImage: "avatars/user-1.png" });

      yield* runTransformImage({ ...harness.capabilities, target: USER_TARGET });

      expect(yield* harness.colourSources).toEqual([]);
      expect(yield* harness.emojiStamps).toEqual([]);
      expect(yield* harness.captionSchedules).toEqual([]);
    }),
  );
});

describe("transform image web targets", () => {
  it.effect("renders the link ladder next to the original and stamps the page", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        webImage: { key: LINK_IMAGE_KEY, width: 2000, transformedAt: null },
      });

      yield* runTransformImage({
        ...harness.capabilities,
        target: {
          ...LINK_TARGET,
          previousImageKey: "web/pages/page-1/aaaaaaaaaaaaaaaa",
          previousImageWidth: 500,
        },
      });

      const uploads = yield* harness.uploads;

      expect(yield* harness.reads).toEqual([{ bucket: "aphrodite", objectUrl: LINK_IMAGE_KEY }]);
      expect(yield* harness.renders).toEqual([
        "avif:320",
        "webp:320",
        "avif:768",
        "webp:768",
        "avif:1536",
        "webp:1536",
        "jpeg:1536",
      ]);
      expect(uploadKeys(uploads)).toEqual(allLinkVariantKeys(LINK_IMAGE_KEY, 2000));
      expect(uploads[0]?.key).toBe(`${LINK_IMAGE_KEY}__v/w320.avif`);
      expect(Array.dedupe(Array.map(uploads, ({ bucket }) => bucket))).toEqual(["aphrodite"]);
      expect(yield* harness.webStamps).toEqual([
        {
          expectedKey: LINK_IMAGE_KEY,
          target: {
            ...LINK_TARGET,
            previousImageKey: "web/pages/page-1/aaaaaaaaaaaaaaaa",
            previousImageWidth: 500,
          },
          transformedAt: new Date(0),
        },
      ]);
      expect(yield* harness.deletions).toEqual([
        {
          bucket: "aphrodite",
          keys: allLinkVariantKeys("web/pages/page-1/aaaaaaaaaaaaaaaa", 500),
        },
      ]);
      expect(yield* harness.stamps).toEqual([]);
    }),
  );

  it.effect("renders still link rungs from the first frame of an animated source", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        probe: ANIMATED_PROBE,
        webImage: { key: LINK_IMAGE_KEY, width: null, transformedAt: null },
      });

      yield* runTransformImage({ ...harness.capabilities, target: LINK_TARGET });

      expect(Array.filter(yield* harness.renders, (render) => render.endsWith("animated"))).toEqual(
        [],
      );
      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("renders only the webp 32 and 64 favicon rungs and stamps the favicon", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        probe: FAVICON_PROBE,
        webImage: { key: FAVICON_KEY, width: 64, transformedAt: null },
      });

      yield* runTransformImage({
        ...harness.capabilities,
        target: { ...FAVICON_TARGET, previousImageKey: "web/favicons/favicon-1/old" },
      });

      expect(yield* harness.renders).toEqual(["webp:32", "webp:64"]);
      expect(uploadKeys(yield* harness.uploads)).toEqual([
        `${FAVICON_KEY}__v/w32.webp`,
        `${FAVICON_KEY}__v/w64.webp`,
      ]);
      expect(Array.map(yield* harness.webStamps, ({ expectedKey }) => expectedKey)).toEqual([
        FAVICON_KEY,
      ]);
      expect(yield* harness.deletions).toEqual([
        {
          bucket: "aphrodite",
          keys: [
            "web/favicons/favicon-1/old__v/w32.webp",
            "web/favicons/favicon-1/old__v/w64.webp",
          ],
        },
      ]);
    }),
  );

  it.effect("never deletes a previous key outside the row's own prefix", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        webImage: { key: LINK_IMAGE_KEY, width: 2000, transformedAt: null },
      });

      yield* Effect.forEach([LINK_IMAGE_KEY, "web/pages/page-2/aaaaaaaaaaaaaaaa"], (previous) =>
        runTransformImage({
          ...harness.capabilities,
          target: { ...LINK_TARGET, previousImageKey: previous, previousImageWidth: 2000 },
        }),
      );

      expect(yield* harness.deletions).toEqual([]);
    }),
  );

  it.effect("skips a source above the pixel limit without rendering", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        probe: { ...STILL_PROBE, height: 8000, width: 8000 },
        webImage: { key: LINK_IMAGE_KEY, width: 8000, transformedAt: null },
      });

      yield* runTransformImage({ ...harness.capabilities, target: LINK_TARGET });

      expect(yield* harness.renders).toEqual([]);
      expect(yield* harness.webStamps).toEqual([]);
    }),
  );

  it.effect("completes without work when the row or its image is missing", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      yield* runTransformImage({ ...harness.capabilities, target: LINK_TARGET });
      yield* runTransformImage({ ...harness.capabilities, target: FAVICON_TARGET });

      expect(yield* harness.reads).toEqual([]);
      expect(yield* harness.uploads).toEqual([]);
      expect(yield* harness.webStamps).toEqual([]);
    }),
  );

  it.effect("stamps only rows whose key still matches", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const database = makeTransformImageDatabase(db);
      const favicon = yield* db.webFavicon.create({
        data: { host: `${createId()}.example.com`, iconKey: FAVICON_KEY },
        select: { id: true },
      });
      const page = yield* db.webPage.create({
        data: {
          faviconId: favicon.id,
          imageKey: LINK_IMAGE_KEY,
          imageWidth: 1200,
          normalizedUrl: `https://example.com/${createId()}`,
          url: "https://example.com/",
        },
        select: { id: true },
      });
      const linkTarget = { _tag: "link", webPageId: page.id } as const;
      const faviconTarget = { _tag: "favicon", faviconId: favicon.id } as const;
      const transformedAt = new Date("2026-09-25T00:00:00.000Z");

      const staleCounts = yield* Effect.all([
        database.stampWebImage({
          expectedKey: "web/pages/replaced",
          target: linkTarget,
          transformedAt,
        }),
        database.stampWebImage({
          expectedKey: "web/favicons/replaced",
          target: faviconTarget,
          transformedAt,
        }),
      ]);
      const loadedAfterStale = yield* Effect.all([
        database.loadWebImage(linkTarget),
        database.loadWebImage(faviconTarget),
      ]);

      expect(staleCounts).toEqual([0, 0]);
      expect(loadedAfterStale).toEqual([
        Option.some({ key: LINK_IMAGE_KEY, width: 1200, transformedAt: null }),
        Option.some({ key: FAVICON_KEY, width: null, transformedAt: null }),
      ]);

      const freshCounts = yield* Effect.all([
        database.stampWebImage({ expectedKey: LINK_IMAGE_KEY, target: linkTarget, transformedAt }),
        database.stampWebImage({ expectedKey: FAVICON_KEY, target: faviconTarget, transformedAt }),
      ]);

      expect(freshCounts).toEqual([1, 1]);
      expect(yield* database.loadWebImage(linkTarget)).toEqual(
        Option.some({ key: LINK_IMAGE_KEY, width: 1200, transformedAt }),
      );
      expect(yield* database.loadWebImage({ _tag: "link", webPageId: "missing" })).toEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: false }))),
  );
});

describe("transform image final failure", () => {
  it.effect("marks a pending upload failed and leaves a completed ladder alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const seedFile = (transformStatus: "Completed" | "Pending", transformRevision: number) =>
        db.fileUpload
          .create({
            data: {
              bucket: "aphrodite",
              fileName: "upload.png",
              fileSize: 10,
              memberId: BRUNO_MEMBER_ID,
              mimeType: "image/png",
              objectUrl: `uploads/${createId()}`,
              status: "Uploaded",
              transformRevision,
              transformStatus,
            },
            select: { id: true },
          })
          .pipe(Effect.map(({ id }) => id));
      const readStatus = (id: string) =>
        db.fileUpload
          .findUniqueOrThrow({ where: { id }, select: { transformStatus: true } })
          .pipe(Effect.map(({ transformStatus }) => transformStatus));

      const pending = yield* seedFile("Pending", 0);
      const completed = yield* seedFile("Completed", LADDER_REVISION);

      yield* Effect.forEach(
        [pending, completed],
        (fileUploadId) =>
          TransformImage.onFinalFailure?.(
            { target: { _tag: "file", fileUploadId } },
            Cause.die("boom"),
          ) ?? Effect.void,
      );

      expect(yield* readStatus(pending)).toBe("Failed");
      expect(yield* readStatus(completed)).toBe("Completed");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          S3TestLayer,
          Layer.succeed(ImageTransform, {} as never),
          Layer.succeed(CustomEmojiCaptionScheduler, { scheduleCaption: () => Effect.void }),
          Layer.succeed(SearchSyncScheduler, {} as never),
          Layer.succeed(VideoMedia, {} as never),
        ),
      ),
    ),
  );
});

describe("transform image registration", () => {
  it("decodes already queued targets unchanged alongside the new entity targets", () => {
    const targets = [
      USER_TARGET,
      ORG_TARGET,
      TEAM_TARGET,
      EMOJI_TARGET,
      FILE_TARGET,
      LINK_TARGET,
      FAVICON_TARGET,
      { _tag: "member-banner", id: "member-1" },
      { _tag: "app-stream", id: "stream-1" },
    ];

    for (const target of targets) {
      expect(Schema.decodeUnknownSync(TransformTargetSchema)(target)).toEqual(target);
    }
  });

  it("derives stable, key-sensitive deduplication ids", () => {
    expect(transformDeduplicationId(FILE_TARGET)).toBe("transform-image:file-1");
    expect(transformDeduplicationId(USER_TARGET, "avatars/a.png")).toBe(
      transformDeduplicationId(USER_TARGET, "avatars/a.png"),
    );
    expect(transformDeduplicationId(USER_TARGET, "avatars/a.png")).toMatch(
      /^transform-image:user-1:[0-9a-f]{16}$/,
    );
    expect(transformDeduplicationId(USER_TARGET, "avatars/a.png")).not.toBe(
      transformDeduplicationId(USER_TARGET, "avatars/b.png"),
    );
  });

  it("derives a key-sensitive deduplication id for a custom emoji", () => {
    expect(transformDeduplicationId(EMOJI_TARGET, EMOJI_IMAGE)).toMatch(
      /^transform-image:emoji-1:[0-9a-f]{16}$/,
    );
  });

  it("keys web targets by their row id", () => {
    expect(transformDeduplicationId(LINK_TARGET, LINK_IMAGE_KEY)).toMatch(
      /^transform-image:page-1:[0-9a-f]{16}$/,
    );
    expect(transformDeduplicationId(FAVICON_TARGET)).toBe("transform-image:favicon-1");
  });

  it("registers the transform-image job", () => {
    expect(Array.map(jobs, ({ id }) => id)).toContain("transform-image");
  });
});

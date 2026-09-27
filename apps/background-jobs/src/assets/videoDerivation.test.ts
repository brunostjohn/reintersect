import type { DerivableUpload } from "#assets/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import sharp from "sharp";
import { vi } from "vitest";
import { EXTRACTED_TEXT_MAX_BYTES } from "#assets/textCap";
import { deriveVideoParts, SEGMENT_TEXT_MAX_BYTES } from "#assets/videoDerivation";

const UPLOAD: DerivableUpload = {
  bucket: "mux",
  derivative: null,
  fileName: "Launch walkthrough.final.mp4",
  fileSize: 3 * 1024 * 1024 * 1024,
  id: "file-1",
  member: { organizationId: "org-1" },
  mimeType: "video/mp4",
  objectUrl: "org-1/launch.mp4",
  width: 1920,
};

const CAPTION = "Launch walkthrough.final";

const POSTER_RUNG_KEY = "org-1/variants/file-1/w1536.jpeg";

const THUMBNAIL_KEY = "org-1/thumbs/file-1.jpg";

const STORED_DERIVATIVE = {
  caption: CAPTION,
  createdAt: new Date(0),
  derivationRevision: 0,
  derivedAt: new Date(0),
  embeddingText: "",
  extractedText: "",
  fileUploadId: "file-1",
  ocrText: "",
  partCount: 0,
  summarizedRevision: 0,
  summaryModel: null,
  summaryShort: "",
  summaryText: "",
  thumbnailKey: THUMBNAIL_KEY,
  updatedAt: new Date(0),
};

interface CueRow {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

interface VideoRow {
  readonly cues: ReadonlyArray<CueRow>;
  readonly status: "Uploading" | "Preparing" | "Ready" | "Errored";
  readonly transcriptStatus: "None" | "Pending" | "Ready" | "Failed";
}

const readyRow = (overrides: Partial<VideoRow> = {}): VideoRow => ({
  cues: [
    { startMs: 0, endMs: 2000, text: "Welcome to the launch." },
    { startMs: 2000, endMs: 5000, text: "Here is the new dashboard." },
  ],
  status: "Ready",
  transcriptStatus: "Ready",
  ...overrides,
});

const makeJpeg = Effect.promise(() =>
  sharp(Buffer.alloc(64 * 36 * 3, 90), { raw: { width: 64, height: 36, channels: 3 } })
    .jpeg()
    .toBuffer(),
).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const missingObject = () =>
  Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }));

interface HarnessOptions {
  readonly rung: Option.Option<Uint8Array>;
  readonly row: VideoRow | null;
}

const makeHarness = ({ rung, row }: HarnessOptions) => {
  const findUnique = vi.fn(() => Effect.succeed(row));
  const readFile = vi.fn(() =>
    Option.match(rung, { onNone: missingObject, onSome: (bytes) => Effect.succeed(bytes) }),
  );
  const uploadFile = vi.fn(() => Effect.succeed({ $metadata: {} }));
  const layer = Layer.mergeAll(
    Layer.effect(
      S3Service,
      Effect.map(S3Service, (s3) => S3Service.make({ ...s3, readFile, uploadFile })),
    ).pipe(Layer.provide(S3TestLayer)),
    Layer.succeed(PrismaService, { videoAsset: { findUnique } } as never),
  );

  return { findUnique, layer, readFile, uploadFile };
};

describe("deriveVideoParts", () => {
  it.effect("waits for ingest when an agent video has no row yet", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: null });

      const parts = yield* deriveVideoParts({ ...UPLOAD, bucket: "agent-attachments-test" }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts).toMatchObject({ caption: "", extractedText: "", settled: false });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("settles a video without a row outside the agent bucket", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: null });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({ caption: "", extractedText: "", settled: true });
      expect(Option.isNone(parts.thumbnailKey)).toBe(true);
    }),
  );

  it.effect("settles an errored video with its caption only", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow({ status: "Errored" }) });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({ caption: CAPTION, extractedText: "", settled: true });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a processing video pending with its caption", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow({ status: "Preparing" }) });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({ caption: CAPTION, extractedText: "", settled: false });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("reuses a stored thumbnail and settles on a ready transcript", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow() });

      const parts = yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts).toMatchObject({
        caption: CAPTION,
        extractedText: "Welcome to the launch. Here is the new dashboard.",
        settled: true,
        thumbnailKey: Option.some(THUMBNAIL_KEY),
      });
      expect(harness.readFile).not.toHaveBeenCalled();
      expect(harness.uploadFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("renders the thumbnail from the poster ladder's jpeg rung", () =>
    Effect.gen(function* () {
      const jpeg = yield* makeJpeg;
      const harness = makeHarness({
        rung: Option.some(jpeg),
        row: readyRow({ transcriptStatus: "Pending" }),
      });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({
        caption: CAPTION,
        settled: false,
        thumbnailKey: Option.some(THUMBNAIL_KEY),
      });
      expect(harness.readFile).toHaveBeenCalledWith({ bucket: "aphrodite", key: POSTER_RUNG_KEY });
      expect(harness.uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: "aphrodite",
          contentType: "image/jpeg",
          key: THUMBNAIL_KEY,
        }),
      );
    }),
  );

  it.effect("reads the rung at the source width when the poster is narrower than 1536", () =>
    Effect.gen(function* () {
      const jpeg = yield* makeJpeg;
      const harness = makeHarness({ rung: Option.some(jpeg), row: readyRow() });

      yield* deriveVideoParts({ ...UPLOAD, width: 720 }).pipe(Effect.provide(harness.layer));

      expect(harness.readFile).toHaveBeenCalledWith({
        bucket: "aphrodite",
        key: "org-1/variants/file-1/w720.jpeg",
      });
    }),
  );

  it.effect("stays pending while the poster rung is missing", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow() });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({ caption: "", extractedText: "", settled: false });
      expect(Option.isNone(parts.thumbnailKey)).toBe(true);
      expect(harness.uploadFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("settles with caption and transcript when the poster cannot become a thumbnail", () =>
    Effect.gen(function* () {
      const harness = makeHarness({
        rung: Option.some(new Uint8Array([1, 2, 3, 4])),
        row: readyRow(),
      });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({
        caption: CAPTION,
        extractedText: "Welcome to the launch. Here is the new dashboard.",
        settled: true,
      });
      expect(Option.isNone(parts.thumbnailKey)).toBe(true);
      expect(harness.uploadFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a thumbnail failure pending while the transcript is pending", () =>
    Effect.gen(function* () {
      const harness = makeHarness({
        rung: Option.some(new Uint8Array([1, 2, 3, 4])),
        row: readyRow({ transcriptStatus: "Pending" }),
      });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts).toMatchObject({ caption: CAPTION, settled: false });
      expect(Option.isNone(parts.thumbnailKey)).toBe(true);
    }),
  );

  it.effect("stays pending without reading storage before the ladder stamps a width", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow() });

      const parts = yield* deriveVideoParts({ ...UPLOAD, width: null }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts.settled).toBe(false);
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("settles a ready video without cues when no transcript exists", () =>
    Effect.gen(function* () {
      const harness = makeHarness({
        rung: Option.none(),
        row: readyRow({ cues: [], transcriptStatus: "None" }),
      });

      const parts = yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts).toMatchObject({ caption: CAPTION, extractedText: "", settled: true });
    }),
  );

  it.effect("caps the transcript text at the extracted text budget", () =>
    Effect.gen(function* () {
      const cue = { startMs: 0, endMs: 1000, text: "é".repeat(4096) };
      const harness = makeHarness({
        rung: Option.none(),
        row: readyRow({ cues: Array.from({ length: 16 }, () => cue), transcriptStatus: "Failed" }),
      });

      const parts = yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(new TextEncoder().encode(parts.extractedText).byteLength).toBeLessThanOrEqual(
        EXTRACTED_TEXT_MAX_BYTES,
      );
      expect(parts.extractedText.endsWith("é")).toBe(true);
      expect(parts.settled).toBe(true);
    }),
  );

  it.effect("reads only the cues the extracted text budget can hold", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow() });

      yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(harness.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            cues: expect.objectContaining({ take: EXTRACTED_TEXT_MAX_BYTES / 2 + 1 }),
          }),
        }),
      );
    }),
  );

  it.effect("packs 15 second transcript groups into minute-long segment parts", () =>
    Effect.gen(function* () {
      const cues = Array.from({ length: 40 }, (_, seq) => ({
        startMs: seq * 5000,
        endMs: seq * 5000 + 4000,
        text: `Line ${seq}.`,
      }));
      const harness = makeHarness({ rung: Option.none(), row: readyRow({ cues }) });

      const parts = yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts.extractedText).toBe(cues.map(({ text }) => text).join(" "));
      expect(
        parts.parts.map(({ index, kind, label, meta }) => ({ index, kind, label, meta })),
      ).toStrictEqual([
        {
          index: 0,
          kind: "segment",
          label: "0:00",
          meta: Option.some({ startMs: 0, endMs: 59_000 }),
        },
        {
          index: 1,
          kind: "segment",
          label: "1:00",
          meta: Option.some({ startMs: 60_000, endMs: 119_000 }),
        },
        {
          index: 2,
          kind: "segment",
          label: "2:00",
          meta: Option.some({ startMs: 120_000, endMs: 179_000 }),
        },
        {
          index: 3,
          kind: "segment",
          label: "3:00",
          meta: Option.some({ startMs: 180_000, endMs: 199_000 }),
        },
      ]);
      expect(parts.parts[0]).toMatchObject({
        text: [
          "[0:00] Line 0. Line 1. Line 2.",
          "[0:15] Line 3. Line 4. Line 5.",
          "[0:30] Line 6. Line 7. Line 8.",
          "[0:45] Line 9. Line 10. Line 11.",
        ].join("\n"),
        charCount: 125,
        figureHeavy: false,
        ocr: false,
      });
      expect(parts.parts[3]?.text).toBe("[3:00] Line 36. Line 37. Line 38.\n[3:15] Line 39.");
    }),
  );

  it.effect("starts a new segment before its text passes the byte budget", () =>
    Effect.gen(function* () {
      const cues = Array.from({ length: 5 }, (_, seq) => ({
        startMs: seq * 15_000,
        endMs: seq * 15_000 + 15_000,
        text: seq === 4 ? "y".repeat(2000) : "x".repeat(400),
      }));
      const harness = makeHarness({ rung: Option.none(), row: readyRow({ cues }) });

      const parts = yield* deriveVideoParts({ ...UPLOAD, derivative: STORED_DERIVATIVE }).pipe(
        Effect.provide(harness.layer),
      );

      expect(parts.parts.map(({ label }) => label)).toStrictEqual(["0:00", "0:30", "1:00"]);
      expect(parts.parts.map(({ meta }) => meta)).toStrictEqual([
        Option.some({ startMs: 0, endMs: 30_000 }),
        Option.some({ startMs: 30_000, endMs: 60_000 }),
        Option.some({ startMs: 60_000, endMs: 75_000 }),
      ]);
      expect(
        parts.parts.every(
          ({ text }) => new TextEncoder().encode(text).byteLength <= SEGMENT_TEXT_MAX_BYTES,
        ),
      ).toBe(true);
    }),
  );

  it.effect("leaves an errored video without segment parts", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ rung: Option.none(), row: readyRow({ status: "Errored" }) });

      const parts = yield* deriveVideoParts(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(parts.parts).toStrictEqual([]);
    }),
  );
});

import type { AssetRuntimeUnavailableError } from "#assets/runtimeCheck";
import type { DerivableUpload } from "#assets/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { GenericS3ErrorCause, MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  provideTestAiTrace,
  S3TestLayer,
} from "@reintersect/effect/test";
import { Array, ConfigProvider, Effect, Layer, Option, Redacted, Ref } from "effect";
import sharp from "sharp";
import { vi } from "vitest";
import { deriveAsset } from "#assets/deriveAsset";
import {
  CAPTION_SOURCE_MAX_BYTES,
  DERIVATION_MAX_BYTES,
  OFFICE_DERIVATION_MAX_BYTES,
} from "#assets/limits";
import { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";
import {
  buildDocx,
  buildIworkKey,
  buildPdf,
  buildPptx,
  buildPptxWithNotes,
  buildScannedPdf,
  buildXlsx,
  buildZipBomb,
} from "#testFixtures/documents";

const runtime = vi.hoisted(() => ({ unavailable: false }));

vi.mock("#assets/runtimeCheck", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#assets/runtimeCheck")>();
  const unless = <A>(
    load: Effect.Effect<A, AssetRuntimeUnavailableError>,
    module: "sharp" | "unpdf",
  ) =>
    Effect.suspend(() =>
      runtime.unavailable ? Effect.fail(new actual.AssetRuntimeUnavailableError({ module })) : load,
    );

  return {
    ...actual,
    loadSharp: unless(actual.loadSharp, "sharp"),
    loadUnpdf: unless(actual.loadUnpdf, "unpdf"),
  };
});

const encoder = new TextEncoder();

const CAPTIONING_DISABLED = ConfigProvider.fromMap(
  new Map([["ASSET_CAPTIONING_ENABLED", "false"]]),
);

const CAPTIONING_ENABLED = ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "false"]]));

const UPLOAD: DerivableUpload = {
  bucket: "aphrodite",
  derivative: null,
  fileName: "notes.md",
  fileSize: 32,
  id: "file-1",
  member: { organizationId: "org-1" },
  mimeType: "text/markdown",
  objectUrl: "org-1/notes.md",
  width: null,
};

const IMAGE_UPLOAD: DerivableUpload = { ...UPLOAD, fileName: "chart.png", mimeType: "image/png" };

const PDF_UPLOAD: DerivableUpload = {
  ...UPLOAD,
  fileName: "deck.pdf",
  mimeType: "application/pdf",
};

const officeUpload = (fileName: string, mimeType: string): DerivableUpload => ({
  ...UPLOAD,
  fileName,
  mimeType,
});

const DOCX_UPLOAD = officeUpload(
  "plan.docx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
);

const XLSX_UPLOAD = officeUpload(
  "budget.xlsx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
);

const PPTX_UPLOAD = officeUpload(
  "deck.pptx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
);

const SUMMARY_FIELDS = {
  partCount: 0,
  summaryModel: null,
  summaryShort: "",
  summaryText: "",
  summarizedRevision: 0,
};

const settledDerivative = (derivationRevision: number) => ({
  ...SUMMARY_FIELDS,
  caption: "",
  createdAt: new Date(0),
  derivationRevision,
  derivedAt: new Date(0),
  embeddingText: "cached",
  extractedText: "cached",
  fileUploadId: "file-1",
  ocrText: "",
  thumbnailKey: null,
  updatedAt: new Date(0),
});

const KEY_UPLOAD = officeUpload("launch.key", "application/vnd.apple.keynote");

const missingObject = () =>
  Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }));

const chatCompletion = (content: string) => ({
  id: "gen-1",
  provider: "Google",
  model: "google/gemini-3.5-flash-lite",
  object: "chat.completion",
  created: 1_700_000_000,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 300, completion_tokens: 40, total_tokens: 340, cost: 0.0001 },
});

const captionModelLayer = (requests: Ref.Ref<ReadonlyArray<string>>, content: string) =>
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
          Ref.update(requests, (sent) => [
            ...sent,
            request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
          ]).pipe(
            Effect.as(
              HttpClientResponse.fromWeb(
                request,
                new Response(JSON.stringify(chatCompletion(content)), {
                  status: 200,
                  headers: { "content-type": "application/json" },
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );

interface HarnessOptions {
  readonly captionContent?: string;
  readonly read: () => Effect.Effect<Uint8Array, S3Error>;
  readonly summarizedRevision?: number;
  readonly videoAsset?: { readonly cues: ReadonlyArray<never>; readonly status: "Errored" };
}

const makeHarness = Effect.fn("test.makeDeriveHarness")(function* ({
  captionContent = "{}",
  read,
  summarizedRevision = 0,
  videoAsset,
}: HarnessOptions) {
  const requests = yield* Ref.make<ReadonlyArray<string>>([]);
  const summaries = yield* Ref.make<ReadonlyArray<unknown>>([]);

  const upsert = vi.fn(({ create }: { create: Record<string, unknown> }) =>
    Effect.succeed({
      ...SUMMARY_FIELDS,
      ...create,
      summarizedRevision,
      createdAt: new Date(0),
      updatedAt: new Date(0),
    }),
  );
  const deleteParts = vi.fn(() => Effect.succeed({ count: 0 }));
  const createParts = vi.fn(({ data }: { data: ReadonlyArray<unknown> }) => ({
    count: data.length,
  }));
  const updateUploads = vi.fn(() => Effect.succeed({ count: 1 }));
  const readFile = vi.fn(read);
  const uploadFile = vi.fn(() => Effect.succeed({ $metadata: {} }));
  const S3Layer = Layer.effect(
    S3Service,
    Effect.map(S3Service, (s3) =>
      S3Service.make({ ...s3, readAgentAttachment: readFile, readFile, uploadFile }),
    ),
  ).pipe(Layer.provide(S3TestLayer));
  const layer = Layer.mergeAll(
    S3Layer,
    AiObservabilityTestLayer,
    captionModelLayer(requests, captionContent),
    Layer.succeed(PrismaService, {
      $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
      fileUpload: { updateMany: updateUploads },
      fileUploadDerivative: { upsert },
      videoAsset: { findUnique: () => Effect.succeed(videoAsset ?? null) },
      voiceMemo: { findUnique: () => Effect.succeed(null) },
      fileUploadPart: {
        createMany: (args: { data: ReadonlyArray<unknown> }) =>
          Effect.sync(() => createParts(args)),
        deleteMany: deleteParts,
      },
    } as never),
    Layer.succeed(DocumentSummaryScheduler, {
      scheduleSummary: (options) => Ref.update(summaries, (scheduled) => [...scheduled, options]),
    }),
  );

  return {
    createParts,
    deleteParts,
    layer,
    readFile,
    requests: Ref.get(requests),
    summaries: Ref.get(summaries),
    updateUploads,
    upsert,
    uploadFile,
  };
});

const makePng = (edge: number) =>
  Effect.promise(() =>
    sharp(Buffer.alloc(edge * edge * 3, 120), { raw: { width: edge, height: edge, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer(),
  ).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const CAPTION_JSON = JSON.stringify({ caption: "A flat grey square.", ocrText: "Q3" });

const derived = (upload: DerivableUpload, config: ConfigProvider.ConfigProvider) =>
  deriveAsset(upload).pipe(provideTestAiTrace(), Effect.withConfigProvider(config));

describe("deriveAsset", () => {
  it.effect("reuses a derivative at the current revision without reading the object", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("unused")) });
      const derivative = {
        ...SUMMARY_FIELDS,
        caption: "",
        createdAt: new Date(0),
        derivationRevision: 2,
        derivedAt: new Date(0),
        embeddingText: "notes.md. cached",
        extractedText: "cached",
        fileUploadId: "file-1",
        ocrText: "",
        thumbnailKey: null,
        updatedAt: new Date(0),
      };

      const result = yield* deriveAsset({ ...UPLOAD, derivative }).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toBe(derivative);
      expect(harness.readFile).not.toHaveBeenCalled();
      expect(harness.upsert).not.toHaveBeenCalled();
    }),
  );

  it.effect("re-derives a derivative from an older revision", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(encoder.encode("# Fresh notes")),
      });
      const derivative = {
        ...SUMMARY_FIELDS,
        caption: "",
        createdAt: new Date(0),
        derivationRevision: 0,
        derivedAt: null,
        embeddingText: "",
        extractedText: "",
        fileUploadId: "file-1",
        ocrText: "",
        thumbnailKey: null,
        updatedAt: new Date(0),
      };

      const result = yield* deriveAsset({ ...UPLOAD, derivative }).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({
        derivationRevision: 2,
        embeddingText: "notes.md. # Fresh notes",
        extractedText: "# Fresh notes",
        partCount: 1,
      });
      expect(harness.upsert).toHaveBeenCalledTimes(1);
      expect(harness.deleteParts).toHaveBeenCalledWith({ where: { fileUploadId: "file-1" } });
      expect(harness.createParts).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            fileUploadId: "file-1",
            kind: "Section",
            index: 0,
            label: "notes.md",
            text: "# Fresh notes",
            charCount: 13,
            figureHeavy: false,
            ocr: false,
            meta: undefined,
            revision: 2,
          }),
        ],
      });
      expect(harness.updateUploads).not.toHaveBeenCalled();
      expect(yield* harness.summaries).toEqual([{ fileUploadId: "file-1", derivationRevision: 2 }]);
    }),
  );

  it.effect("stores a pending derivative when the object is missing", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: missingObject });

      const result = yield* deriveAsset(UPLOAD).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        caption: "",
        derivationRevision: 0,
        embeddingText: "notes.md.",
        extractedText: "",
        fileUploadId: "file-1",
        ocrText: "",
        thumbnailKey: null,
      });
      expect(result.derivedAt).toBeInstanceOf(Date);
    }),
  );

  it.effect("stores a pending derivative for seed fixtures without reading storage", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("unused")) });

      const result = yield* deriveAsset({ ...UPLOAD, bucket: "seed-fixtures" }).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({ derivationRevision: 0, embeddingText: "notes.md." });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("fails without saving when storage fails for another reason", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () =>
          Effect.fail(
            new S3Error({
              cause: new GenericS3ErrorCause({
                message: "unavailable",
                method: "readFile",
                originalError: Option.none(),
              }),
            }),
          ),
      });

      const error = yield* Effect.flip(deriveAsset(UPLOAD).pipe(Effect.provide(harness.layer)));

      expect(error).toMatchObject({ _tag: "S3Error", cause: { _tag: "GenericS3ErrorCause" } });
      expect(harness.upsert).not.toHaveBeenCalled();
    }),
  );

  it.effect("skips unsupported kinds without reading the object", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("zip")) });

      const result = yield* deriveAsset({
        ...UPLOAD,
        fileName: "bundle.zip",
        mimeType: "application/zip",
      }).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        derivationRevision: 1,
        embeddingText: "bundle.zip.",
      });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("derives videos from their Mux row before the size gate without reading bytes", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(encoder.encode("video")),
        videoAsset: { cues: [], status: "Errored" },
      });

      const result = yield* deriveAsset({
        ...UPLOAD,
        bucket: "mux",
        fileName: "demo.mp4",
        fileSize: 3 * 1024 * 1024 * 1024,
        mimeType: "video/mp4",
      }).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        derivationRevision: 2,
        caption: "demo",
        embeddingText: "demo.mp4. demo",
        thumbnailKey: null,
      });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("skips text extraction above the text size limit without reading", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("large")) });

      const result = yield* deriveAsset({ ...UPLOAD, fileSize: 512 * 1024 }).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({
        derivationRevision: 2,
        embeddingText: "notes.md.",
        extractedText: "",
      });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps images and PDFs above the derivation ceiling to their file name", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("huge")) });
      const fileSize = DERIVATION_MAX_BYTES + 1;

      const image = yield* deriveAsset({ ...IMAGE_UPLOAD, fileSize }).pipe(
        Effect.provide(harness.layer),
      );
      const pdf = yield* deriveAsset({
        ...UPLOAD,
        fileName: "deck.pdf",
        fileSize,
        mimeType: "application/pdf",
      }).pipe(Effect.provide(harness.layer));

      expect(image).toMatchObject({
        derivationRevision: 1,
        embeddingText: "chart.png.",
        thumbnailKey: null,
      });
      expect(pdf).toMatchObject({
        derivationRevision: 3,
        embeddingText: "deck.pdf.",
        partCount: 0,
      });
      expect(harness.readFile).not.toHaveBeenCalled();
      expect(harness.createParts).not.toHaveBeenCalled();
      expect(yield* harness.summaries).toEqual([]);
    }),
  );

  it.effect("stores a pending derivative with its thumbnail while captioning is off", () =>
    Effect.gen(function* () {
      const png = yield* makePng(64);
      const harness = yield* makeHarness({ read: () => Effect.succeed(png) });

      const result = yield* derived(IMAGE_UPLOAD, CAPTIONING_DISABLED).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({
        caption: "",
        derivationRevision: 0,
        embeddingText: "chart.png.",
        thumbnailKey: "org-1/thumbs/file-1.jpg",
      });
      expect(harness.uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: "aphrodite",
          contentType: "image/jpeg",
          key: "org-1/thumbs/file-1.jpg",
        }),
      );
      expect(yield* harness.requests).toHaveLength(0);
    }),
  );

  it.effect("stores the caption and OCR text from the original image", () =>
    Effect.gen(function* () {
      const png = yield* makePng(64);
      const harness = yield* makeHarness({
        captionContent: CAPTION_JSON,
        read: () => Effect.succeed(png),
      });

      const result = yield* derived(IMAGE_UPLOAD, CAPTIONING_ENABLED).pipe(
        Effect.provide(harness.layer),
      );
      const [request = ""] = yield* harness.requests;

      expect(result).toMatchObject({
        caption: "A flat grey square.",
        derivationRevision: 1,
        ocrText: "Q3",
        thumbnailKey: "org-1/thumbs/file-1.jpg",
      });
      expect(request).toContain("image/png");
    }),
  );

  it.effect("captions the thumbnail when the original is too large to send", () =>
    Effect.gen(function* () {
      const png = yield* makePng(1300);
      const harness = yield* makeHarness({
        captionContent: CAPTION_JSON,
        read: () => Effect.succeed(png),
      });

      yield* derived({ ...IMAGE_UPLOAD, fileSize: png.byteLength }, CAPTIONING_ENABLED).pipe(
        Effect.provide(harness.layer),
      );
      const [request = ""] = yield* harness.requests;

      expect(png.byteLength).toBeGreaterThan(CAPTION_SOURCE_MAX_BYTES);
      expect(request).toContain("image/jpeg");
      expect(request).not.toContain("image/png");
    }),
  );

  it.effect("settles an image whose caption fails, keeping the thumbnail", () =>
    Effect.gen(function* () {
      const png = yield* makePng(64);
      const harness = yield* makeHarness({
        captionContent: JSON.stringify({ caption: "missing OCR" }),
        read: () => Effect.succeed(png),
      });

      const result = yield* derived(IMAGE_UPLOAD, CAPTIONING_ENABLED).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({
        caption: "",
        derivationRevision: 1,
        ocrText: "",
        thumbnailKey: "org-1/thumbs/file-1.jpg",
      });
      expect(harness.upsert).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("stores pending derivatives when sharp or unpdf is unavailable", () =>
    Effect.gen(function* () {
      const png = yield* makePng(64);
      const harness = yield* makeHarness({ read: () => Effect.succeed(png) });
      runtime.unavailable = true;

      const [image, pdf] = yield* Effect.all([
        derived(IMAGE_UPLOAD, CAPTIONING_DISABLED),
        deriveAsset({ ...UPLOAD, fileName: "deck.pdf", mimeType: "application/pdf" }),
      ]).pipe(
        Effect.provide(harness.layer),
        Effect.ensuring(Effect.sync(() => (runtime.unavailable = false))),
      );

      expect(image).toMatchObject({
        derivationRevision: 0,
        embeddingText: "chart.png.",
        thumbnailKey: null,
      });
      expect(pdf).toMatchObject({ derivationRevision: 0, embeddingText: "deck.pdf." });
      expect(harness.uploadFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("extracts docx, xlsx, and pptx text at the office revision", () =>
    Effect.gen(function* () {
      const docx = yield* makeHarness({
        read: () => Effect.succeed(buildDocx(["Quarterly plan", "Ship it"])),
      });
      const xlsx = yield* makeHarness({
        read: () =>
          Effect.succeed(
            buildXlsx(
              [
                ["Name", "Total"],
                ["Ada", 42],
              ],
              "Budget",
            ),
          ),
      });
      const pptx = yield* makeHarness({
        read: () => Effect.succeed(buildPptx(["Roadmap", "Launch day"])),
      });

      const document = yield* deriveAsset(DOCX_UPLOAD).pipe(Effect.provide(docx.layer));
      const spreadsheet = yield* deriveAsset(XLSX_UPLOAD).pipe(Effect.provide(xlsx.layer));
      const presentation = yield* deriveAsset(PPTX_UPLOAD).pipe(Effect.provide(pptx.layer));

      expect(document).toMatchObject({ derivationRevision: 3, partCount: 1, thumbnailKey: null });
      expect(document.extractedText).toContain("Quarterly plan");
      expect(document.extractedText).toContain("Ship it");
      expect(spreadsheet).toMatchObject({
        derivationRevision: 3,
        extractedText: "[sheet Budget]\nName,Total\nAda,42",
        partCount: 1,
      });
      expect(xlsx.createParts).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            kind: "Sheet",
            label: "Budget",
            meta: { rows: 2, cols: 2, header: ["Name", "Total"] },
            revision: 3,
          }),
        ],
      });
      expect(presentation.extractedText).toBe("[slide 1]\nRoadmap\n\n[slide 2]\nLaunch day");
      expect(presentation.embeddingText).toContain("deck.pptx.");
      expect(presentation.partCount).toBe(2);
    }),
  );

  it.effect("keeps office files above the office ceiling to their file name without reading", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(buildDocx(["unused"])) });

      const result = yield* deriveAsset({
        ...DOCX_UPLOAD,
        fileSize: OFFICE_DERIVATION_MAX_BYTES + 1,
      }).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        derivationRevision: 3,
        embeddingText: "plan.docx.",
        extractedText: "",
      });
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("settles a zip bomb with empty parts", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(buildZipBomb()) });

      const result = yield* deriveAsset(DOCX_UPLOAD).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        derivationRevision: 3,
        embeddingText: "plan.docx.",
        extractedText: "",
        partCount: 0,
      });
      expect(harness.readFile).toHaveBeenCalledTimes(1);
      expect(harness.deleteParts).toHaveBeenCalledTimes(1);
      expect(harness.createParts).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps audio, fonts, and other files to their name without reading", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(encoder.encode("bytes")) });
      const uploads = [
        officeUpload("memo.mp3", "audio/mpeg"),
        officeUpload("brand.woff2", "font/woff2"),
        officeUpload("clip.mp4", "video/mp4"),
      ];

      const results = yield* Effect.forEach(uploads, (upload) =>
        deriveAsset(upload).pipe(Effect.provide(harness.layer)),
      );

      expect(results.map(({ derivationRevision }) => derivationRevision)).toEqual([2, 1, 2]);
      expect(results.map(({ embeddingText }) => embeddingText)).toEqual([
        "memo.mp3.",
        "brand.woff2.",
        "clip.mp4.",
      ]);
      expect(harness.readFile).not.toHaveBeenCalled();
    }),
  );

  it.effect("re-derives a PDF at revision 2 but keeps an image at revision 1", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(buildPdf([["Quarterly plan"]])),
      });
      const image = { ...IMAGE_UPLOAD, derivative: settledDerivative(1) };

      const kept = yield* deriveAsset(image).pipe(Effect.provide(harness.layer));
      const rederived = yield* derived(
        { ...PDF_UPLOAD, derivative: settledDerivative(2) },
        CAPTIONING_DISABLED,
      ).pipe(Effect.provide(harness.layer));

      expect(kept).toBe(image.derivative);
      expect(rederived).toMatchObject({ derivationRevision: 3 });
      expect(harness.readFile).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("extracts PDF text and page parts without storing a thumbnail", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(buildPdf([["Quarterly plan"], ["Second page notes"]])),
      });

      const result = yield* derived(PDF_UPLOAD, CAPTIONING_DISABLED).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({ derivationRevision: 3, partCount: 2, thumbnailKey: null });
      expect(result.extractedText).toContain("[page 2]");
      expect(result.extractedText).toContain("Second page notes");
      expect(harness.uploadFile).not.toHaveBeenCalled();
      expect(harness.createParts).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ kind: "Page", index: 0, label: "1", figureHeavy: true }),
          expect.objectContaining({
            kind: "Page",
            index: 1,
            label: "2",
            text: "Second page notes",
          }),
        ],
      });
      expect(harness.updateUploads).toHaveBeenCalledWith({
        where: { id: "file-1", pageCount: null },
        data: { pageCount: 2 },
      });
      expect(yield* harness.requests).toHaveLength(0);
    }),
  );

  it.effect("skips the summary when the current revision is already summarized", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(buildPdf([["Quarterly plan"]])),
        summarizedRevision: 3,
      });

      yield* derived(PDF_UPLOAD, CAPTIONING_DISABLED).pipe(Effect.provide(harness.layer));

      expect(yield* harness.summaries).toEqual([]);
    }),
  );

  it.effect("reads the text of a scanned PDF from its rendered pages", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        captionContent: JSON.stringify({ caption: "A scanned invoice.", ocrText: "Invoice 42" }),
        read: () => Effect.succeed(buildScannedPdf(2)),
      });

      const result = yield* derived(PDF_UPLOAD, CAPTIONING_ENABLED).pipe(
        Effect.provide(harness.layer),
      );
      const requests = yield* harness.requests;

      expect(requests).toHaveLength(2);
      expect(requests.every((request) => request.includes("image/jpeg"))).toBe(true);
      expect(result).toMatchObject({ caption: "", derivationRevision: 3, partCount: 2 });
      expect(result.extractedText).toBe("[page 1]\nInvoice 42\n\n[page 2]\nInvoice 42");
      expect(harness.createParts).toHaveBeenCalledWith({
        data: Array.makeBy(2, (index) =>
          expect.objectContaining({ index, text: "Invoice 42", ocr: true }),
        ),
      });
    }),
  );

  it.effect("leaves scanned pages empty while captioning is off", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ read: () => Effect.succeed(buildScannedPdf(2)) });

      const result = yield* derived(PDF_UPLOAD, CAPTIONING_DISABLED).pipe(
        Effect.provide(harness.layer),
      );

      expect(yield* harness.requests).toHaveLength(0);
      expect(result).toMatchObject({ derivationRevision: 3, partCount: 2 });
      expect(harness.createParts).toHaveBeenCalledWith({
        data: Array.makeBy(2, (index) =>
          expect.objectContaining({ index, text: "", ocr: false, figureHeavy: true }),
        ),
      });
    }),
  );

  it.effect("derives an iWork file from its QuickLook preview PDF", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () =>
          Effect.succeed(
            buildIworkKey(Option.some(buildPdf([["Launch keynote"], ["Timeline slide"]]))),
          ),
      });

      const result = yield* derived(KEY_UPLOAD, CAPTIONING_DISABLED).pipe(
        Effect.provide(harness.layer),
      );

      expect(result).toMatchObject({ derivationRevision: 2, partCount: 2 });
      expect(result.extractedText).toContain("[page 2]\nTimeline slide");
      expect(harness.updateUploads).toHaveBeenCalledWith({
        where: { id: "file-1", pageCount: null },
        data: { pageCount: 2 },
      });
    }),
  );

  it.effect("settles an iWork file without a preview to its file name", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () => Effect.succeed(buildIworkKey(Option.none())),
      });

      const result = yield* deriveAsset(KEY_UPLOAD).pipe(Effect.provide(harness.layer));

      expect(result).toMatchObject({
        derivationRevision: 2,
        embeddingText: "launch.key.",
        partCount: 0,
      });
      expect(yield* harness.summaries).toEqual([]);
    }),
  );

  it.effect("stores pptx slides with their speaker notes as parts", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        read: () =>
          Effect.succeed(
            buildPptxWithNotes([{ body: "Roadmap", notes: "Mention the beta" }, { body: "Q&A" }]),
          ),
      });

      yield* deriveAsset(PPTX_UPLOAD).pipe(Effect.provide(harness.layer));

      expect(harness.createParts).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            kind: "Slide",
            label: "1",
            text: "Roadmap\n\nNotes:\nMention the beta",
          }),
          expect.objectContaining({ kind: "Slide", label: "2", text: "Q&A" }),
        ],
      });
    }),
  );
});

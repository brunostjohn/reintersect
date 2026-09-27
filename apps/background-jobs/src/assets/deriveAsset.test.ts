import type { DerivableUpload } from "#assets/deriveAsset";
import type { AssetRuntimeUnavailableError } from "#assets/runtimeCheck";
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
import { ConfigProvider, Effect, Layer, Option, Redacted, Ref } from "effect";
import sharp from "sharp";
import { vi } from "vitest";
import {
  CAPTION_SOURCE_MAX_BYTES,
  DERIVATION_MAX_BYTES,
  DERIVATION_REVISION,
  deriveAsset,
} from "#assets/deriveAsset";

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
  readonly videoAsset?: { readonly cues: ReadonlyArray<never>; readonly status: "Errored" };
}

const makeHarness = Effect.fn("test.makeDeriveHarness")(function* ({
  captionContent = "{}",
  read,
  videoAsset,
}: HarnessOptions) {
  const requests = yield* Ref.make<ReadonlyArray<string>>([]);
  const upsert = vi.fn(({ create }: { create: Record<string, unknown> }) =>
    Effect.succeed({ ...create, createdAt: new Date(0), updatedAt: new Date(0) }),
  );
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
      fileUploadDerivative: { upsert },
      videoAsset: { findUnique: () => Effect.succeed(videoAsset ?? null) },
    } as never),
  );

  return { layer, readFile, requests: Ref.get(requests), upsert, uploadFile };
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
        caption: "",
        createdAt: new Date(0),
        derivationRevision: DERIVATION_REVISION,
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
        derivationRevision: DERIVATION_REVISION,
        embeddingText: "notes.md. # Fresh notes",
        extractedText: "# Fresh notes",
      });
      expect(harness.upsert).toHaveBeenCalledTimes(1);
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
        derivationRevision: DERIVATION_REVISION,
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
        derivationRevision: DERIVATION_REVISION,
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
        derivationRevision: DERIVATION_REVISION,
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
        derivationRevision: DERIVATION_REVISION,
        embeddingText: "chart.png.",
        thumbnailKey: null,
      });
      expect(pdf).toMatchObject({
        derivationRevision: DERIVATION_REVISION,
        embeddingText: "deck.pdf.",
      });
      expect(harness.readFile).not.toHaveBeenCalled();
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
        derivationRevision: DERIVATION_REVISION,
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
        derivationRevision: DERIVATION_REVISION,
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
});

import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AiObservability } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { OCR_PAGES_MAX } from "#assets/limits";
import { ocrScannedPages } from "#assets/pdfOcr";
import { pdfPagePart } from "#assets/pdfText";

const fakes = vi.hoisted(() => ({ renderPdfPages: vi.fn() }));

vi.mock("#assets/pdfRender", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#assets/pdfRender")>()),
  renderPdfPages: fakes.renderPdfPages,
}));

vi.mock("#assets/caption", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#assets/caption")>()),
    captioningActive: EffectModule.succeed(true),
  };
});

const UnreachedServices = Layer.mergeAll(
  Layer.succeed(AiObservability, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const TEXT_PAGES = 15;
const SCANNED_PAGES = 14;

describe("ocrScannedPages", () => {
  it.effect("renders the first twelve scanned pages wherever they sit in the document", () => {
    fakes.renderPdfPages.mockImplementation(() => Effect.succeed([]));

    const parts = [
      ...Array.makeBy(TEXT_PAGES, (index) =>
        pdfPagePart(`Page ${index + 1} has a full paragraph of extracted text.`, index),
      ),
      ...Array.makeBy(SCANNED_PAGES, (offset) => pdfPagePart("", TEXT_PAGES + offset)),
    ];

    return Effect.gen(function* () {
      const result = yield* ocrScannedPages({
        bytes: new Uint8Array(),
        fileUploadId: "file-1",
        parts,
      });

      expect(fakes.renderPdfPages).toHaveBeenCalledWith(
        expect.objectContaining({
          pages: Array.makeBy(OCR_PAGES_MAX, (offset) => TEXT_PAGES + offset),
        }),
      );
      expect(result).toEqual(parts);
    }).pipe(Effect.provide(UnreachedServices));
  });
});

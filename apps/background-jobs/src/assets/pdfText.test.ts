import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import { FIGURE_HEAVY_MAX_CHARS, PARTS_MAX } from "#assets/limits";
import { extractPdfText } from "#assets/pdfText";
import { EXTRACTED_TEXT_MAX_BYTES, TRUNCATION_MARKER } from "#assets/textCap";
import { buildPdf } from "#testFixtures/documents";

describe("extractPdfText", () => {
  it.effect("marks each page and counts pages", () =>
    Effect.gen(function* () {
      const result = yield* extractPdfText(
        buildPdf([["Quarterly plan", "Ship the thing"], ["Second page notes"]]),
      );

      expect(result.pageCount).toBe(2);
      expect(result.text).toContain("[page 1]");
      expect(result.text).toContain("[page 2]");
      expect(result.text).toContain("Quarterly plan");
      expect(result.text.indexOf("[page 1]")).toBeLessThan(result.text.indexOf("Second page"));
      expect(result.text).not.toContain(TRUNCATION_MARKER);
    }),
  );

  it.effect("caps long text on a line boundary with a truncation marker", () =>
    Effect.gen(function* () {
      const line = "The quick brown fox jumps over the lazy dog again and again";
      const pages = Array.makeBy(30, (page) =>
        Array.makeBy(60, (index) => `${page}-${index} ${line}`),
      );

      const result = yield* extractPdfText(buildPdf(pages));

      expect(result.pageCount).toBe(30);
      expect(Buffer.byteLength(result.text)).toBeLessThanOrEqual(EXTRACTED_TEXT_MAX_BYTES);
      expect(result.text.endsWith(`\n${TRUNCATION_MARKER}`)).toBe(true);
      expect(result.text.split("\n").at(-2)).toMatch(/dog again and again$|^\[page \d+\]$/u);
    }),
  );

  it.effect("returns one page part per page with its number as the label", () =>
    Effect.gen(function* () {
      const longPage = Array.makeBy(8, (index) => `${index} ${"Quarterly plan notes ".repeat(3)}`);
      const result = yield* extractPdfText(buildPdf([longPage, ["Chart"]]));

      expect(result.parts).toEqual([
        expect.objectContaining({ kind: "page", index: 0, label: "1", figureHeavy: false }),
        expect.objectContaining({
          kind: "page",
          index: 1,
          label: "2",
          text: "Chart",
          charCount: 5,
          figureHeavy: true,
          ocr: false,
          meta: Option.none(),
        }),
      ]);
      expect(result.parts[0]?.charCount).toBeGreaterThanOrEqual(FIGURE_HEAVY_MAX_CHARS);
    }),
  );

  it.effect("keeps at most the part cap while counting every page", () =>
    Effect.gen(function* () {
      const result = yield* extractPdfText(
        buildPdf(Array.makeBy(PARTS_MAX + 1, (index) => `Page ${index + 1}`)),
      );

      expect(result.pageCount).toBe(PARTS_MAX + 1);
      expect(result.parts).toHaveLength(PARTS_MAX);
      expect(result.parts.at(-1)).toMatchObject({ index: PARTS_MAX - 1, label: String(PARTS_MAX) });
    }),
  );

  it.effect("fails with a safe tagged error for bytes that are not a PDF", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(extractPdfText(new TextEncoder().encode("not a pdf")));

      expect(error._tag).toBe("PdfTextError");
      expect(error.message).toBe("Could not read the PDF text");
    }),
  );
});

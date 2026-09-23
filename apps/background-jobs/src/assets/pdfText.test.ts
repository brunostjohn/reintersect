import { describe, expect, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { extractPdfText, PDF_TEXT_MAX_BYTES, PDF_TEXT_TRUNCATION_MARKER } from "#assets/pdfText";

const escapePdfText = (text: string) => text.replace(/[\\()]/gu, (character) => `\\${character}`);

const pageStream = (lines: ReadonlyArray<string>) =>
  [
    "BT",
    "/F1 10 Tf",
    "12 TL",
    "20 780 Td",
    ...lines.map((line) => `(${escapePdfText(line)}) Tj T*`),
    "ET",
  ].join("\n");

const buildPdf = (pages: ReadonlyArray<ReadonlyArray<string>>) => {
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((lines, index) => {
      const stream = pageStream(lines);

      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`,
        `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
      ];
    }),
  ];
  const header = "%PDF-1.4\n";
  const bodies = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`);
  const offsets = Array.scan(
    bodies,
    Buffer.byteLength(header),
    (offset, body) => offset + Buffer.byteLength(body),
  );
  const xrefOffset = offsets[bodies.length];
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...bodies.map((_, index) => `${String(offsets[index]).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
  ].join("\n");

  return new Uint8Array(Buffer.from(`${header}${bodies.join("")}${xref}\n`, "latin1"));
};

describe("extractPdfText", () => {
  it.effect("marks each page and counts pages", () =>
    Effect.gen(function* () {
      const result = yield* extractPdfText(
        buildPdf([["Quarterly plan", "Ship the thing"], ["Second page notes"]]),
      );

      expect(result.pages).toBe(2);
      expect(result.text).toContain("[page 1]");
      expect(result.text).toContain("[page 2]");
      expect(result.text).toContain("Quarterly plan");
      expect(result.text.indexOf("[page 1]")).toBeLessThan(result.text.indexOf("Second page"));
      expect(result.text).not.toContain(PDF_TEXT_TRUNCATION_MARKER);
    }),
  );

  it.effect("caps long text on a line boundary with a truncation marker", () =>
    Effect.gen(function* () {
      const line = "The quick brown fox jumps over the lazy dog again and again";
      const pages = Array.makeBy(30, (page) =>
        Array.makeBy(60, (index) => `${page}-${index} ${line}`),
      );

      const result = yield* extractPdfText(buildPdf(pages));

      expect(result.pages).toBe(30);
      expect(Buffer.byteLength(result.text)).toBeLessThanOrEqual(PDF_TEXT_MAX_BYTES);
      expect(result.text.endsWith(`\n${PDF_TEXT_TRUNCATION_MARKER}`)).toBe(true);
      expect(result.text.split("\n").at(-2)).toMatch(/dog again and again$|^\[page \d+\]$/u);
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

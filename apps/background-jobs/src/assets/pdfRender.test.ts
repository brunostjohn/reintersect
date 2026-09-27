import { describe, expect, it } from "@effect/vitest";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { Array, Effect } from "effect";
import { PdfRenderError, renderPdfSourceImage } from "#assets/pdfRender";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

const PAGE_WIDTH = 612;

const PAGE_HEIGHT = 792;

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
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`,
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

describe("renderPdfSourceImage", () => {
  it.effect("renders the first page to a PNG and counts pages", () =>
    Effect.gen(function* () {
      const rendered = yield* renderPdfSourceImage(
        buildPdf([["Quarterly plan", "Ship the thing"], ["Second page notes"]]),
      );

      expect(Array.fromIterable(rendered.png.subarray(0, 4))).toEqual(PNG_MAGIC);
      expect(rendered.pageCount).toBe(2);
      expect(Math.max(rendered.width, rendered.height)).toBeGreaterThan(0);
      expect(Math.max(rendered.width, rendered.height)).toBeLessThanOrEqual(ATTACHMENT_MAX_WIDTH);
      expect(rendered.width / rendered.height).toBeCloseTo(PAGE_WIDTH / PAGE_HEIGHT, 2);
    }),
  );

  it.effect("fails with PdfRenderError for bytes that are not a PDF", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        renderPdfSourceImage(new Uint8Array(Buffer.from("not a pdf at all"))),
      );

      expect(error).toBeInstanceOf(PdfRenderError);
      expect(error.message).toBe("Could not open the PDF");
    }),
  );
});

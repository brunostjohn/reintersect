import { zipSync } from "fflate";
import { FIXTURE_MTIME } from "./zip.ts";

const PREVIEW_JPEG_BASE64 =
  "/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAgUFBcUFxsbGxsbGyAeICEhISAgICAhISEkJCQqKiokJCQhISQkKCgqKi4vLisrKisvLzIyMjw8OTlGRkhWVmf/xABhAAEAAgMBAQAAAAAAAAAAAAAABQQGAQIDBwEBAAIDAQEAAAAAAAAAAAAAAAQDBQIBBgcQAQADAQEAAAAAAAAAAAAAAAABAgMRIREBAQEBAQAAAAAAAAAAAAAAAAECEQP/wAARCABAAEADARIAAhIAAxIA/9oADAMBAAIRAxEAPwDIR6sfJBzM8U9LOrsxtJ1O889R2lkVpZIzErMZTywzHlhStPZeS+NmQxORcAAAAAAAA+hzPIUdLPPxdmPmOZ2sh5ZR2lkVpZJzErMZTywzHllUtPZea2Nk7M5FgAAAAAAAAADINLIvS3UDMScx5nywzHnnirM9crXUuTkbgAAAAAAAAAAANz60461k42AAAAAAAAAAAAAAf//Z";

const PAGE_COUNT = 2;

const pageContent = (pageNumber: number) =>
  [
    "BT",
    "/F1 28 Tf",
    "72 700 Td",
    `(Reintersect sample page ${pageNumber}) Tj`,
    "/F1 14 Tf",
    "0 -40 Td",
    "(A deterministic fixture for the file preview stories.) Tj",
    "ET",
  ].join("\n");

const pdfObjects = () => {
  const pageNumbers = Array.from({ length: PAGE_COUNT }, (_, index) => index + 1);
  const fontObject = 3 + PAGE_COUNT * 2;
  const kids = pageNumbers.map((page) => `${1 + page * 2} 0 R`).join(" ");

  const pages = pageNumbers.flatMap((page) => {
    const content = pageContent(page);

    return [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${2 + page * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ];
  });

  return [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${PAGE_COUNT} >>`,
    ...pages,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Title (Reintersect sample) /Producer (Reintersect fixtures) /CreationDate (D:20260101000000Z) >>",
  ];
};

export const buildPdf = () => {
  const objects = pdfObjects();
  const header = "%PDF-1.4\n";

  const bodies = objects.map((body, index) => `${index + 1} 0 obj\n${body}\nendobj\n`);
  const offsets = bodies.map((_, index) =>
    bodies.slice(0, index).reduce((total, body) => total + body.length, header.length),
  );
  const xrefOffset = bodies.reduce((total, body) => total + body.length, header.length);

  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
  ].join("\n");
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(`${header}${bodies.join("")}${xref}\n${trailer}`);
};

export const buildPages = (pdf: Uint8Array) =>
  zipSync(
    {
      "QuickLook/Preview.pdf": [pdf, { level: 0 }],
      "preview.jpg": [Uint8Array.from(Buffer.from(PREVIEW_JPEG_BASE64, "base64")), { level: 0 }],
    },
    { mtime: FIXTURE_MTIME },
  );

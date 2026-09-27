import { Array, Option } from "effect";
import { strToU8, zipSync } from "fflate";
import * as XLSX from "xlsx";
import { OFFICE_UNZIPPED_MAX_BYTES } from "#assets/limits";

const CENTRAL_DIRECTORY_SIGNATURE = 0x02_01_4b_50;

const CENTRAL_DIRECTORY_UNCOMPRESSED_SIZE_OFFSET = 24;

const escapePdfText = (text: string) => text.replace(/[\\()]/gu, (character) => `\\${character}`);

const escapeXml = (text: string) =>
  text.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);

const pageStream = (lines: ReadonlyArray<string>) =>
  [
    "BT",
    "/F1 10 Tf",
    "12 TL",
    "20 780 Td",
    ...lines.map((line) => `(${escapePdfText(line)}) Tj T*`),
    "ET",
  ].join("\n");

const buildPdfFromStreams = (pages: ReadonlyArray<string>) => {
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((stream, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageIds[index] + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    ]),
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

export const buildPdf = (pages: ReadonlyArray<string | ReadonlyArray<string>>) =>
  buildPdfFromStreams(pages.map((lines) => pageStream(Array.ensure(lines))));

const SCANNED_PAGE_STREAM = "0.4 g\n72 400 468 300 re f";

export const buildScannedPdf = (pageCount: number) =>
  buildPdfFromStreams(Array.makeBy(pageCount, () => SCANNED_PAGE_STREAM));

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const DOCX_HEADING_STYLES = [1, 2, 3]
  .map(
    (level) =>
      `<w:style w:type="paragraph" w:styleId="Heading${level}"><w:name w:val="heading ${level}"/></w:style>`,
  )
  .join("");

export interface DocxParagraph {
  readonly text: string;
  readonly heading?: number;
}

const docxParagraph = ({ heading, text }: DocxParagraph) =>
  [
    "<w:p>",
    heading === undefined ? "" : `<w:pPr><w:pStyle w:val="Heading${heading}"/></w:pPr>`,
    `<w:r><w:t>${escapeXml(text)}</w:t></w:r></w:p>`,
  ].join("");

const buildDocxDocument = (paragraphs: ReadonlyArray<DocxParagraph>) =>
  zipSync({
    "[Content_Types].xml": strToU8(
      [
        XML_DECLARATION,
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
        "</Types>",
      ].join(""),
    ),
    "_rels/.rels": strToU8(
      [
        XML_DECLARATION,
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>',
        "</Relationships>",
      ].join(""),
    ),
    "word/styles.xml": strToU8(
      [
        XML_DECLARATION,
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        DOCX_HEADING_STYLES,
        "</w:styles>",
      ].join(""),
    ),
    "word/document.xml": strToU8(
      [
        XML_DECLARATION,
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
        ...paragraphs.map(docxParagraph),
        "</w:body></w:document>",
      ].join(""),
    ),
  });

export const buildDocx = (paragraphs: ReadonlyArray<string>) =>
  buildDocxDocument(paragraphs.map((text) => ({ text })));

export const buildDocxWithHeadings = (paragraphs: ReadonlyArray<DocxParagraph>) =>
  buildDocxDocument(paragraphs);

export const buildXlsx = (
  rows: ReadonlyArray<ReadonlyArray<string | number>>,
  sheetName = "Sheet1",
) => {
  const book = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet(rows.map((row) => [...row])),
    sheetName,
  );

  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
};

const PRESENTATION_NAMESPACES =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

const drawingParagraphs = (text: string) =>
  text
    .split("\n")
    .map((line) => `<a:p><a:r><a:rPr lang="en-US"/><a:t>${escapeXml(line)}</a:t></a:r></a:p>`)
    .join("");

const slideXml = (text: string) =>
  strToU8(`${XML_DECLARATION}<p:sld ${PRESENTATION_NAMESPACES}>${drawingParagraphs(text)}</p:sld>`);

const notesXml = (text: string, slideNumber: number) =>
  strToU8(
    [
      XML_DECLARATION,
      `<p:notes ${PRESENTATION_NAMESPACES}>`,
      `<a:p><a:fld id="{1}" type="slidenum"><a:t>${slideNumber}</a:t></a:fld></a:p>`,
      drawingParagraphs(text),
      "</p:notes>",
    ].join(""),
  );

const notesRelsXml = (notesNumber: number) =>
  strToU8(
    [
      XML_DECLARATION,
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>',
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${notesNumber}.xml"/>`,
      "</Relationships>",
    ].join(""),
  );

const PPTX_CONTENT_TYPES = strToU8(
  [
    XML_DECLARATION,
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="xml" ContentType="application/xml"/>',
    "</Types>",
  ].join(""),
);

export const buildPptx = (slides: ReadonlyArray<string>) =>
  zipSync({
    "[Content_Types].xml": PPTX_CONTENT_TYPES,
    ...Object.fromEntries(
      slides.map((slide, index) => [`ppt/slides/slide${index + 1}.xml`, slideXml(slide)]),
    ),
  });

export interface PptxSlideWithNotes {
  readonly body: string;
  readonly notes?: string;
  readonly notesNumber?: number;
}

export const buildPptxWithNotes = (slides: ReadonlyArray<PptxSlideWithNotes>) =>
  zipSync({
    "[Content_Types].xml": PPTX_CONTENT_TYPES,
    ...Object.fromEntries(
      slides.flatMap(({ body, notes, notesNumber }, index) => {
        const slideNumber = index + 1;
        const slide = [`ppt/slides/slide${slideNumber}.xml`, slideXml(body)] as const;

        if (notes === undefined) return [slide];
        if (notesNumber === undefined) {
          return [
            slide,
            [`ppt/notesSlides/notesSlide${slideNumber}.xml`, notesXml(notes, slideNumber)],
          ];
        }

        return [
          slide,
          [`ppt/slides/_rels/slide${slideNumber}.xml.rels`, notesRelsXml(notesNumber)],
          [`ppt/notesSlides/notesSlide${notesNumber}.xml`, notesXml(notes, slideNumber)],
        ];
      }),
    ),
  });

const ODF_NAMESPACES = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"',
].join(" ");

const odfPackage = (mimeType: string, body: string) =>
  zipSync({
    mimetype: strToU8(mimeType),
    "content.xml": strToU8(
      `${XML_DECLARATION}<office:document-content ${ODF_NAMESPACES}><office:body>${body}</office:body></office:document-content>`,
    ),
  });

export const buildOdt = (paragraphs: ReadonlyArray<DocxParagraph>) =>
  odfPackage(
    "application/vnd.oasis.opendocument.text",
    `<office:text>${paragraphs
      .map(({ heading, text }) =>
        heading === undefined
          ? `<text:p>${escapeXml(text)}</text:p>`
          : `<text:h text:outline-level="${heading}">${escapeXml(text)}</text:h>`,
      )
      .join("")}</office:text>`,
  );

export const buildOdp = (slides: ReadonlyArray<PptxSlideWithNotes>) =>
  odfPackage(
    "application/vnd.oasis.opendocument.presentation",
    `<office:presentation>${slides
      .map(
        ({ body, notes }, index) =>
          `<draw:page draw:name="page${index + 1}"><draw:frame><draw:text-box><text:p>${escapeXml(body)}</text:p></draw:text-box></draw:frame>${
            notes === undefined
              ? ""
              : `<presentation:notes><draw:frame><draw:text-box><text:p>${escapeXml(notes)}</text:p></draw:text-box></draw:frame></presentation:notes>`
          }</draw:page>`,
      )
      .join("")}</office:presentation>`,
  );

export const buildIworkKey = (preview: Option.Option<Uint8Array>) =>
  zipSync({
    "Index/Document.iwa": new Uint8Array([0, 1, 2, 3]),
    ...Option.match(preview, {
      onNone: () => ({}),
      onSome: (pdf) => ({ "QuickLook/Preview.pdf": pdf }),
    }),
  });

export const buildZipBomb = () => {
  const zip = zipSync({ "word/document.xml": strToU8("<w:document/>") }, { level: 0 });
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const centralDirectory = Option.getOrThrow(
    Array.findFirst(
      Array.makeBy(zip.byteLength - 4, (offset) => offset),
      (offset) => view.getUint32(offset, true) === CENTRAL_DIRECTORY_SIGNATURE,
    ),
  );

  view.setUint32(
    centralDirectory + CENTRAL_DIRECTORY_UNCOMPRESSED_SIZE_OFFSET,
    OFFICE_UNZIPPED_MAX_BYTES + 1,
    true,
  );

  return zip;
};

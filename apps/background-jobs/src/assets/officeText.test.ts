import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import * as XLSX from "xlsx";
import { PART_TEXT_MAX_BYTES } from "#assets/limits";
import { type ExtractOfficeTextOptions, extractOfficeText } from "#assets/officeText";
import { EXTRACTED_TEXT_MAX_BYTES, TRUNCATION_MARKER } from "#assets/textCap";
import {
  buildDocx,
  buildDocxWithHeadings,
  buildOdp,
  buildOdt,
  buildPptx,
  buildPptxWithNotes,
  buildXlsx,
  buildZipBomb,
} from "#testFixtures/documents";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const pptx = (bytes: Uint8Array): ExtractOfficeTextOptions => ({
  bytes,
  fileName: "deck.pptx",
  kind: "presentation",
  mimeType: PPTX_MIME,
});

const docx = (bytes: Uint8Array): ExtractOfficeTextOptions => ({
  bytes,
  fileName: "notes.docx",
  kind: "document",
  mimeType: DOCX_MIME,
});

describe("extractOfficeText", () => {
  it.effect("joins docx paragraphs", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText(docx(buildDocx(["Quarterly plan", "Ship & tell"])));

      expect(result.text).toContain("Quarterly plan");
      expect(result.text).toContain("Ship & tell");
      expect(result.text.indexOf("Quarterly plan")).toBeLessThan(result.text.indexOf("Ship"));
      expect(result.text).not.toContain(TRUNCATION_MARKER);
    }),
  );

  it.effect("renders xlsx sheets as labelled CSV blocks", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: buildXlsx(
          [
            ["Name", "Total"],
            ["Ada", 42],
          ],
          "Budget",
        ),
        fileName: "budget.xlsx",
        kind: "spreadsheet",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(result.text).toBe("[sheet Budget]\nName,Total\nAda,42");
    }),
  );

  it.effect("reads legacy xls workbooks with codepage support", () =>
    Effect.gen(function* () {
      const book = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Café", 7]]), "Menu");
      const result = yield* extractOfficeText({
        bytes: new Uint8Array(XLSX.write(book, { type: "array", bookType: "biff8" })),
        fileName: "menu.xls",
        kind: "spreadsheet",
        mimeType: "application/vnd.ms-excel",
      });

      expect(result.text).toBe("[sheet Menu]\nCafé,7");
    }),
  );

  it.effect("passes csv through without SheetJS", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: new TextEncoder().encode("a,b\n1,2\n"),
        fileName: "data.csv",
        kind: "spreadsheet",
        mimeType: "text/csv",
      });

      expect(result.text).toBe("a,b\n1,2\n");
    }),
  );

  it.effect("labels pptx slides in numeric order and decodes entities", () =>
    Effect.gen(function* () {
      const slides = Array.makeBy(11, (index) => `Slide ${index + 1} title\nR&D <notes>`);
      const result = yield* extractOfficeText({
        bytes: buildPptx(slides),
        fileName: "deck.pptx",
        kind: "presentation",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      });

      expect(result.text.startsWith("[slide 1]\nSlide 1 title\nR&D <notes>\n\n[slide 2]")).toBe(
        true,
      );
      expect(result.text.indexOf("[slide 2]")).toBeLessThan(result.text.indexOf("[slide 10]"));
      expect(result.text).toContain("[slide 11]\nSlide 11 title");
    }),
  );

  it.effect("rejects legacy .doc as an unsupported format", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        extractOfficeText({ ...docx(new Uint8Array([1, 2, 3])), fileName: "old.doc" }),
      );

      expect(error._tag).toBe("OfficeTextError");
      expect(error.reason).toBe("unsupported_format");
    }),
  );

  it.effect("reports garbage bytes as unreadable", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        extractOfficeText(docx(new TextEncoder().encode("definitely not a zip"))),
      );

      expect(error.reason).toBe("unreadable");
    }),
  );

  it.effect("refuses a zip whose declared size exceeds the unzipped budget", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(extractOfficeText(docx(buildZipBomb())));

      expect(error.reason).toBe("too_large");
    }),
  );

  it.effect("caps long docx text with the truncation marker", () =>
    Effect.gen(function* () {
      const paragraphs = Array.makeBy(
        2000,
        (index) => `${index} The quick brown fox jumps over the lazy dog`,
      );
      const result = yield* extractOfficeText(docx(buildDocx(paragraphs)));

      expect(Buffer.byteLength(result.text)).toBeLessThanOrEqual(EXTRACTED_TEXT_MAX_BYTES);
      expect(result.text.endsWith(`\n${TRUNCATION_MARKER}`)).toBe(true);
    }),
  );

  it.effect("splits docx sections at h1 to h3 headings with their level", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText(
        docx(
          buildDocxWithHeadings([
            { text: "Draft for review" },
            { text: "Goals", heading: 1 },
            { text: "Ship the beta" },
            { text: "Risks & mitigations", heading: 2 },
            { text: "Hiring" },
            { text: "Timeline", heading: 3 },
          ]),
        ),
      );

      expect(result.parts).toEqual([
        expect.objectContaining({
          kind: "section",
          index: 0,
          label: "Part 1",
          meta: Option.none(),
        }),
        expect.objectContaining({
          index: 1,
          label: "Goals",
          text: "Ship the beta",
          meta: Option.some({ level: 1 }),
        }),
        expect.objectContaining({
          index: 2,
          label: "Risks & mitigations",
          text: "Hiring",
          meta: Option.some({ level: 2 }),
        }),
        expect.objectContaining({ index: 3, label: "Timeline", text: "", charCount: 0 }),
      ]);
      expect(result.parts[0]?.text).toBe("Draft for review");
      expect(result.text).toContain("Risks & mitigations");
    }),
  );

  it.effect("chunks a docx without headings into numbered parts", () =>
    Effect.gen(function* () {
      const paragraphs = Array.makeBy(300, (index) => `${index} The quick brown fox jumps over it`);
      const result = yield* extractOfficeText(docx(buildDocx(paragraphs)));

      expect(result.parts.length).toBeGreaterThan(1);
      expect(result.parts.map(({ label }) => label)).toEqual(
        Array.makeBy(result.parts.length, (index) => `Part ${index + 1}`),
      );
      expect(result.parts.every(({ meta }) => Option.isNone(meta))).toBe(true);
      expect(result.parts[0]?.text.startsWith("0 The quick")).toBe(true);
    }),
  );

  it.effect("caps a long docx section at the part limit", () =>
    Effect.gen(function* () {
      const body = Array.makeBy(1500, (index) => ({
        text: `${index} The quick brown fox jumps over the lazy dog`,
      }));
      const result = yield* extractOfficeText(
        docx(buildDocxWithHeadings([{ text: "Appendix", heading: 1 }, ...body])),
      );
      const [section] = result.parts;

      expect(Buffer.byteLength(section?.text ?? "")).toBeLessThanOrEqual(PART_TEXT_MAX_BYTES);
      expect(section?.text.endsWith(`\n${TRUNCATION_MARKER}`)).toBe(true);
    }),
  );

  it.effect("gives each workbook sheet a part with its size and header", () =>
    Effect.gen(function* () {
      const book = XLSX.utils.book_new();

      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([
          ["Name", "Total", "Region"],
          ["Ada", 42, "EU"],
          ["Grace", 7, "US"],
        ]),
        "Budget",
      );
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Only"]]), "Notes");
      const result = yield* extractOfficeText({
        bytes: new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })),
        fileName: "budget.xlsx",
        kind: "spreadsheet",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      expect(result.parts).toEqual([
        expect.objectContaining({
          kind: "sheet",
          index: 0,
          label: "Budget",
          text: "Name,Total,Region\nAda,42,EU\nGrace,7,US",
          meta: Option.some({ rows: 3, cols: 3, header: ["Name", "Total", "Region"] }),
        }),
        expect.objectContaining({
          index: 1,
          label: "Notes",
          meta: Option.some({ rows: 1, cols: 1, header: ["Only"] }),
        }),
      ]);
      expect(result.text).toBe(
        "[sheet Budget]\nName,Total,Region\nAda,42,EU\nGrace,7,US\n\n[sheet Notes]\nOnly",
      );
    }),
  );

  it.effect("reads csv as one sheet with quoted header cells", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: new TextEncoder().encode(
          'name,"city, country",total\nAda,"London, UK",3\nGrace,NYC,4\n',
        ),
        fileName: "people.csv",
        kind: "spreadsheet",
        mimeType: "text/csv",
      });

      expect(result.parts).toEqual([
        expect.objectContaining({
          kind: "sheet",
          index: 0,
          label: "people.csv",
          meta: Option.some({ rows: 3, cols: 3, header: ["name", "city, country", "total"] }),
        }),
      ]);
    }),
  );

  it.effect("splits tsv headers on tabs", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: new TextEncoder().encode("a\tb\n1\t2"),
        fileName: "data.tsv",
        kind: "spreadsheet",
        mimeType: "text/tab-separated-values",
      });

      expect(result.parts[0]?.meta).toEqual(Option.some({ rows: 2, cols: 2, header: ["a", "b"] }));
    }),
  );

  it.effect("appends pptx speaker notes found through the slide relationships", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText(
        pptx(
          buildPptxWithNotes([
            { body: "Roadmap", notes: "Mention the beta", notesNumber: 7 },
            { body: "Launch day", notes: "Thank the team" },
            { body: "Questions" },
          ]),
        ),
      );

      expect(result.parts).toEqual([
        expect.objectContaining({
          kind: "slide",
          index: 0,
          label: "1",
          text: "Roadmap\n\nNotes:\nMention the beta",
          figureHeavy: true,
        }),
        expect.objectContaining({
          index: 1,
          label: "2",
          text: "Launch day\n\nNotes:\nThank the team",
        }),
        expect.objectContaining({ index: 2, label: "3", text: "Questions" }),
      ]);
      expect(result.text).toContain("[slide 1]\nRoadmap\n\nNotes:\nMention the beta");
    }),
  );

  it.effect("marks a text-heavy slide as not figure heavy", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText(
        pptx(buildPptx(["A detailed paragraph. ".repeat(12)])),
      );

      expect(result.parts[0]?.figureHeavy).toBe(false);
    }),
  );

  it.effect("reads odt headings into sections", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: buildOdt([
          { text: "Overview", heading: 1 },
          { text: "Q3 & Q4 targets" },
          { text: "Details", heading: 2 },
          { text: "Hire two engineers" },
        ]),
        fileName: "plan.odt",
        kind: "document",
        mimeType: "application/vnd.oasis.opendocument.text",
      });

      expect(result.parts).toEqual([
        expect.objectContaining({
          label: "Overview",
          text: "Q3 & Q4 targets",
          meta: Option.some({ level: 1 }),
        }),
        expect.objectContaining({
          label: "Details",
          text: "Hire two engineers",
          meta: Option.some({ level: 2 }),
        }),
      ]);
    }),
  );

  it.effect("reads odp pages as slides with their notes", () =>
    Effect.gen(function* () {
      const result = yield* extractOfficeText({
        bytes: buildOdp([{ body: "Welcome", notes: "Say hello" }, { body: "Agenda" }]),
        fileName: "talk.odp",
        kind: "presentation",
        mimeType: "application/vnd.oasis.opendocument.presentation",
      });

      expect(result.parts).toEqual([
        expect.objectContaining({
          kind: "slide",
          label: "1",
          text: "Welcome\n\nNotes:\nSay hello",
        }),
        expect.objectContaining({ kind: "slide", label: "2", text: "Agenda" }),
      ]);
      expect(result.text).toBe("[slide 1]\nWelcome\n\nNotes:\nSay hello\n\n[slide 2]\nAgenda");
    }),
  );
});

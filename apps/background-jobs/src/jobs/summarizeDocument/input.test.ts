import type { DocumentSummaryPart } from "#jobs/summarizeDocument/types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES } from "#assets/documentSummary.prompt";
import {
  DOCUMENT_SUMMARY_FIRST_PART_MAX_BYTES,
  DOCUMENT_SUMMARY_OUTLINE_MAX,
  DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES,
  documentSummaryInput,
  documentSummaryKind,
  documentSummarySample,
} from "#jobs/summarizeDocument/input";

const byteLength = (text: string) => new TextEncoder().encode(text).byteLength;

const page = (index: number, text: string, label = `${index + 1}`): DocumentSummaryPart => ({
  charCount: text.length,
  index,
  kind: "Page",
  label,
  text,
});

const longPages = (count: number) =>
  Array.makeBy(count, (index) => page(index, `Page ${index + 1} body. ${"x".repeat(4000)}`));

const markers = (sample: string) =>
  Array.map(Array.fromIterable(sample.matchAll(/^\[page ([^\]]+)\]$/gmu)), ([, label]) => label);

describe("documentSummaryKind", () => {
  it("maps files onto the prompt's document kinds", () => {
    expect(documentSummaryKind({ fileName: "q2.pdf", mimeType: "application/pdf" })).toBe("pdf");
    expect(documentSummaryKind({ fileName: "leads.csv", mimeType: "text/csv" })).toBe("csv");
    expect(documentSummaryKind({ fileName: "notes.md", mimeType: "text/markdown" })).toBe(
      "markdown",
    );
    expect(documentSummaryKind({ fileName: "log.txt", mimeType: "text/plain" })).toBe("text");
    expect(
      documentSummaryKind({
        fileName: "budget.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    ).toBe("spreadsheet");
    expect(documentSummaryKind({ fileName: "deck.key", mimeType: "application/zip" })).toBe("pdf");
    expect(documentSummaryKind({ fileName: "demo.mp4", mimeType: "video/mp4" })).toBe(
      "video transcript",
    );
  });
});

describe("documentSummaryInput", () => {
  it("renders a video's transcript segments as moment chunks", () => {
    const segment = (index: number, label: string, text: string): DocumentSummaryPart => ({
      charCount: text.length,
      index,
      kind: "Segment",
      label,
      text,
    });

    const input = documentSummaryInput({
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      parts: [
        segment(0, "0:00", "[0:00] Welcome to the demo."),
        segment(1, "1:00", "[1:00] Here is the billing page."),
      ],
    });

    expect(input).toStrictEqual({
      fileName: "demo.mp4",
      kind: "video transcript",
      outline: [
        { kind: "segment", number: 1, label: "0:00", chars: 27 },
        { kind: "segment", number: 2, label: "1:00", chars: 32 },
      ],
      sample:
        "[moment 0:00]\n[0:00] Welcome to the demo.\n\n[moment 1:00]\n[1:00] Here is the billing page.",
    });
  });
});

describe("documentSummarySample", () => {
  it("keeps a short document whole, in order, with a marker per part", () => {
    const sample = documentSummarySample([
      page(0, "Revenue grew."),
      page(1, "   "),
      page(2, "Costs fell.", "Costs"),
    ]);

    expect(sample).toBe("[page 1]\nRevenue grew.\n\n[page Costs]\nCosts fell.");
  });

  it("caps the first part at 3 KiB and every other head at 1 KiB", () => {
    const sample = documentSummarySample(longPages(3));
    const [first, second, third] = sample.split("\n\n");

    expect(byteLength(first ?? "")).toBe(
      byteLength("[page 1]\n") + DOCUMENT_SUMMARY_FIRST_PART_MAX_BYTES,
    );
    expect(byteLength(second ?? "")).toBe(
      byteLength("[page 2]\n") + DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES,
    );
    expect(byteLength(third ?? "")).toBe(
      byteLength("[page 3]\n") + DOCUMENT_SUMMARY_PART_HEAD_MAX_BYTES,
    );
  });

  it("spreads heads evenly through a long document and stays under 12 KiB", () => {
    const sample = documentSummarySample(longPages(100));
    const labels = markers(sample);

    expect(byteLength(sample)).toBeLessThanOrEqual(DOCUMENT_SUMMARY_SAMPLE_MAX_BYTES);
    expect(labels[0]).toBe("1");
    expect(labels).toContain("100");
    expect(labels.length).toBeGreaterThan(4);
    expect(labels.length).toBeLessThan(12);
    expect(labels).toEqual([...labels].sort((left, right) => Number(left) - Number(right)));
  });

  it("always includes the head of a summary or conclusion part", () => {
    const parts = [
      ...longPages(60),
      page(60, `Findings. ${"y".repeat(3000)}`, "Executive Summary"),
      page(61, `Wrap up. ${"z".repeat(3000)}`, "Conclusions"),
      ...Array.map(longPages(60), (part) => ({ ...part, index: part.index + 62 })),
    ];
    const labels = markers(documentSummarySample(parts));

    expect(labels).toContain("Executive Summary");
    expect(labels).toContain("Conclusions");
  });

  it("never splits a multi-byte character at the byte cap", () => {
    const sample = documentSummarySample([page(0, "é".repeat(4000))]);

    expect(sample).not.toContain("\uFFFD");
    expect(byteLength(sample)).toBeLessThanOrEqual(
      byteLength("[page 1]\n") + DOCUMENT_SUMMARY_FIRST_PART_MAX_BYTES,
    );
  });

  it("is empty when no part carries text", () => {
    expect(documentSummarySample([page(0, ""), page(1, " \n ")])).toBe("");
  });
});

describe("documentSummaryInput", () => {
  it("outlines every part with a one-based number and caps the outline at 400 entries", () => {
    const parts = Array.makeBy(450, (index) => page(index, `Body ${index}`));
    const input = documentSummaryInput({
      fileName: "annual-report.pdf",
      mimeType: "application/pdf",
      parts,
    });

    expect(input.fileName).toBe("annual-report.pdf");
    expect(input.kind).toBe("pdf");
    expect(input.outline).toHaveLength(DOCUMENT_SUMMARY_OUTLINE_MAX);
    expect(input.outline[0]).toEqual({ kind: "page", number: 1, label: "1", chars: 6 });
    expect(input.outline[399]?.number).toBe(400);
  });
});

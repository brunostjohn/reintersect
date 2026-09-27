import type { DocumentSummaryPart } from "#jobs/summarizeDocument/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { TINY_DOCUMENT_SUMMARY_BYTES } from "#jobs/summarizeDocument/input";
import { localDocumentSummary } from "#jobs/summarizeDocument/tiny";

const section = (text: string, index = 0): DocumentSummaryPart => ({
  charCount: text.length,
  index,
  kind: "Section",
  label: "notes.txt",
  text,
});

describe("localDocumentSummary", () => {
  it("cuts the short summary at 20 words and the summary at 120 words", () => {
    const words = Array.join(
      Array.makeBy(150, (index) => `w${index}`),
      " ",
    );
    const summary = Option.getOrThrow(localDocumentSummary([section(words)]));

    expect(summary.model).toBeNull();
    expect(summary.shortSummary.split(" ")).toHaveLength(20);
    expect(summary.shortSummary.endsWith("w19…")).toBe(true);
    expect(summary.summary.split(" ")).toHaveLength(120);
    expect(summary.summary.endsWith("w119…")).toBe(true);
  });

  it("joins every part and takes the first non-empty line", () => {
    const summary = Option.getOrThrow(
      localDocumentSummary([section("\n  \n"), section("region = eu-west-1\ntimeout = 30", 1)]),
    );

    expect(summary.shortSummary).toBe("region = eu-west-1");
    expect(summary.summary).toBe("region = eu-west-1 timeout = 30");
  });

  it("leaves a document above the threshold to the model", () => {
    expect(
      localDocumentSummary([section("é".repeat(TINY_DOCUMENT_SUMMARY_BYTES / 2 + 1))]),
    ).toStrictEqual(Option.none());
    expect(
      Option.isSome(localDocumentSummary([section("x".repeat(TINY_DOCUMENT_SUMMARY_BYTES))])),
    ).toBe(true);
  });
});

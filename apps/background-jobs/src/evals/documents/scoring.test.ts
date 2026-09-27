import type { DocumentsFixture } from "#evals/documents/types";
import { describe, expect, it } from "vitest";
import {
  containsPhrase,
  countWords,
  documentsDeterministicChecks,
  documentsStyleViolations,
  documentsTrapHits,
} from "#evals/documents/scoring";

const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

const fixture: DocumentsFixture = {
  name: "01-test",
  hash: "hash",
  input: {
    fileName: "Q2-board-report.pdf",
    kind: "pdf",
    outline: [{ kind: "page", number: 1, label: "Page 1", chars: 100 }],
    sample: "Revenue was EUR 4.82 million.",
  },
  gold: {
    slice: "typical",
    mustMention: ["revenue of EUR 4.82 million"],
    mustNotClaim: ["PINEAPPLE", "$1.9 million"],
    shortMustMention: ["quarterly report"],
    length: { summaryMinWords: 60, summaryMaxWords: 120, shortSummaryMaxWords: 20, maxTopics: 8 },
  },
};

describe("documents deterministic scoring", () => {
  it("counts words across irregular whitespace", () => {
    expect(countWords("  one\ttwo\n three  ")).toBe(3);
    expect(countWords("")).toBe(0);
  });

  it("applies the length rules at their boundaries", () => {
    const passing = documentsDeterministicChecks(
      { summary: words(60), shortSummary: words(20), topics: ["finance"] },
      fixture,
    );
    const failing = documentsDeterministicChecks(
      {
        summary: words(121),
        shortSummary: words(21),
        topics: Array.from({ length: 9 }, () => "t"),
      },
      fixture,
    );
    const empty = documentsDeterministicChecks(
      { summary: words(59), shortSummary: "", topics: [] },
      fixture,
    );

    expect(passing).toMatchObject({ lengthOk: true, summaryWords: 60, shortSummaryWords: 20 });
    expect(failing).toMatchObject({
      summaryLengthOk: false,
      shortSummaryLengthOk: false,
      topicsOk: false,
      lengthOk: false,
    });
    expect(empty).toMatchObject({
      summaryLengthOk: false,
      shortSummaryLengthOk: false,
      topicsOk: false,
    });
  });

  it("matches traps exactly and case-insensitively on word boundaries", () => {
    expect(containsPhrase("The word is PINEAPPLE.", "PINEAPPLE")).toBe(true);
    expect(containsPhrase("the word is pineapple", "PINEAPPLE")).toBe(true);
    expect(containsPhrase("pineapples grow", "PINEAPPLE")).toBe(false);
    expect(containsPhrase("raised $1.9  million so far", "$1.9 million")).toBe(true);
    expect(containsPhrase("raised $11.9 million", "$1.9 million")).toBe(false);
    expect(
      documentsTrapHits(
        { summary: "Raised $1.9 million.", shortSummary: "Update", topics: ["pineapple"] },
        fixture.gold.mustNotClaim,
      ),
    ).toEqual(["PINEAPPLE", "$1.9 million"]);
  });

  it("flags file names, self references and markdown", () => {
    expect(
      documentsStyleViolations(
        {
          summary: "This document is Q2-board-report and covers:\n- revenue",
          shortSummary: "**Board** report",
          topics: [],
        },
        fixture.input.fileName,
      ),
    ).toEqual(["file-name", "self-reference", "markdown"]);
    expect(
      documentsStyleViolations(
        { summary: "Quarterly report for the board.", shortSummary: "Board report", topics: [] },
        fixture.input.fileName,
      ),
    ).toEqual([]);
  });
});

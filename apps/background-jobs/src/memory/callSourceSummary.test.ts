import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Array, HashSet, Option, Order } from "effect";
import {
  callSummaryCitedSeqs,
  callSummaryDedupTexts,
  callSummaryPriorText,
  usableCallSummary,
} from "./callSourceSummary";

const OPEN_QUESTION = {
  _tag: "question",
  text: "Who tells the partners?",
  askedBy: "g1",
  answer: null,
  cites: ["s9"],
} as const;

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Search ships on 30 September",
  overview: { text: "The circle set the ship date.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: { name: "Northwind" },
  nextSteps: [
    { owner: "m2", text: "Run QA on the rewrite.", due: "2026-09-28", cites: ["s3"] },
    { owner: "g1", text: "Send the partner list.", due: null, cites: ["s7"] },
  ],
  topics: [
    {
      title: "Ship date",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "Search ships on 30 September.", cites: ["s2"] },
        {
          _tag: "figure",
          label: "QA",
          value: "Two days",
          statedBy: "m2",
          cites: ["s4", "s5"],
        },
        OPEN_QUESTION,
      ],
    },
  ],
};

const summarised = (summary: CallSummary, summaryTranscriptVersion = 1) =>
  usableCallSummary({ summary, summaryTranscriptVersion }, 1);

describe("usableCallSummary", () => {
  it("reads a summary written for this transcript version that settled something", () => {
    const questionsAndSteps: CallSummary = {
      ...SUMMARY,
      topics: [{ title: "Ship date", purpose: "decide", items: [OPEN_QUESTION] }],
    };

    expect(summarised(SUMMARY)).toStrictEqual(Option.some(SUMMARY));
    expect(summarised(questionsAndSteps)).toStrictEqual(Option.some(questionsAndSteps));
  });

  it("skips a summary that only left questions open or belongs to another version", () => {
    expect(
      summarised({
        ...SUMMARY,
        nextSteps: [],
        topics: [{ title: "Ship date", purpose: "decide", items: [OPEN_QUESTION] }],
      }),
    ).toStrictEqual(Option.none());
    expect(summarised(SUMMARY, 0)).toStrictEqual(Option.none());
    expect(usableCallSummary({ summary: null, summaryTranscriptVersion: 1 }, 1)).toStrictEqual(
      Option.none(),
    );
  });
});

describe("the summary in the call memory source", () => {
  it("collects every segment the overview, the topic items and the next steps cite", () => {
    expect(Array.sort(HashSet.toValues(callSummaryCitedSeqs(SUMMARY)), Order.number)).toStrictEqual(
      [1, 2, 3, 4, 5, 7, 9],
    );
  });

  it("gives the model the headline, what the call agreed and the next steps with their due dates", () => {
    expect(callSummaryPriorText(SUMMARY)).toBe(
      [
        "Call summary: Search ships on 30 September",
        "Agreed on the call (not a Decision):",
        "- Search ships on 30 September.",
        "Next steps:",
        "- Run QA on the rewrite. (due 2026-09-28)",
        "- Send the partner list.",
      ].join("\n"),
    );
  });

  it("searches existing memories for the notes, then the next steps, then the agreements", () => {
    expect(callSummaryDedupTexts(SUMMARY)).toStrictEqual([
      "QA: Two days",
      "Who tells the partners?",
      "Run QA on the rewrite.",
      "Send the partner list.",
      "Search ships on 30 September.",
    ]);
  });
});

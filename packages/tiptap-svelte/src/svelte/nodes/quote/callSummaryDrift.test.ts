import { describe, expect, it } from "vitest";
import { callSummaryQuoteDrifted } from "./callSummaryDrift";

const SUMMARY = {
  schemaVersion: 1,
  headline: "Northwind holds $18 a seat",
  overview: { text: "Pricing held for the pilot.", cites: ["s1"] },
  topics: [
    {
      title: "Pricing",
      purpose: "decide",
      items: [
        {
          _tag: "point",
          text: "Northwind holds $18 a seat if the pilot\n starts in October.",
          cites: ["s12"],
          details: ["Legal reviews the order form first."],
        },
      ],
    },
  ],
  nextSteps: [],
};

const ITEM = { _tag: "item", topic: 0, item: 0 } as const;

describe("callSummaryQuoteDrifted", () => {
  it("holds while every quoted line still reads somewhere in the summary", () => {
    expect(
      callSummaryQuoteDrifted({
        summary: SUMMARY,
        target: ITEM,
        lines: [
          "holds $18 a seat if the pilot starts in October.",
          "Legal reviews the order form first.",
        ],
      }),
    ).toBe(false);
  });

  it("drifts once a quoted line is gone from a regenerated summary", () => {
    expect(
      callSummaryQuoteDrifted({
        summary: SUMMARY,
        target: { _tag: "nextStep", index: 0 },
        lines: ["Northwind holds $20 a seat from January."],
      }),
    ).toBe(true);
  });

  it("says nothing without a summary to compare or for a debrief quote", () => {
    const lines = ["Northwind holds $20 a seat from January."];

    expect(callSummaryQuoteDrifted({ summary: null, target: ITEM, lines })).toBe(false);
    expect(
      callSummaryQuoteDrifted({ summary: SUMMARY, target: { _tag: "debriefLede" }, lines }),
    ).toBe(false);
  });
});

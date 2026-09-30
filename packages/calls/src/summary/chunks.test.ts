import type { CallSummaryItemGeneration, CallSummaryTopicGeneration } from "#schema/generation";
import { describe, expect, it } from "@effect/vitest";
import { labelChunkTopics, mergeChunkSummaries } from "./chunks";

const point = (text: string, cites: readonly string[]): CallSummaryItemGeneration => ({
  kind: "point",
  text,
  details: [],
  cites,
});

const topic = (
  title: string,
  items: readonly CallSummaryItemGeneration[],
): CallSummaryTopicGeneration => ({ title, purpose: "decide", items });

const parts = [
  {
    topics: [
      topic("Pricing", [point("Pricing moves to seats", ["s10", "s11"])]),
      topic("Hiring", [point("Two engineers in Q4", ["s12"])]),
    ],
    nextSteps: [{ text: "Send the quote", owner: "g1", due: null, cites: ["s13"] }],
  },
  {
    topics: [
      topic("Seat pricing", [
        point("Seat pricing again", ["s11", "s40"]),
        { kind: "agreement", text: "Seats from January", cites: ["s11", "s41"] },
        point("Annual billing only", ["s42"]),
      ]),
      topic("Security", [point("SOC 2 report under NDA", ["s50"])]),
    ],
    nextSteps: [
      { text: "Send the quote again", owner: "g1", due: null, cites: ["s13"] },
      { text: "Sign the NDA", owner: "m1", due: null, cites: ["s51"] },
    ],
  },
];

describe("labelChunkTopics", () => {
  it("numbers topics across parts in order", () => {
    expect(labelChunkTopics(parts).map(({ id, part, title }) => [id, part, title])).toEqual([
      ["t1", 1, "Pricing"],
      ["t2", 1, "Hiring"],
      ["t3", 2, "Seat pricing"],
      ["t4", 2, "Security"],
    ]);
  });
});

describe("mergeChunkSummaries", () => {
  it("merges planned topics, drops overlapping items of the same kind and appends unplanned topics", () => {
    const merged = mergeChunkSummaries({
      parts,
      plan: [
        { title: "Pricing", purpose: "assess", parts: ["t1", "t3", "t9"] },
        { title: "Again", purpose: "decide", parts: ["t3"] },
        { title: "Security", purpose: "assess", parts: ["t4"] },
      ],
    });

    expect(merged.topics.map(({ title, purpose }) => [title, purpose])).toEqual([
      ["Pricing", "assess"],
      ["Security", "assess"],
      ["Hiring", "decide"],
    ]);
    expect(merged.topics[0]?.items.map((item) => item.kind)).toEqual([
      "point",
      "agreement",
      "point",
    ]);
    expect(merged.nextSteps.map(({ text }) => text)).toEqual(["Send the quote", "Sign the NDA"]);
  });

  it("caps merged items per topic and the number of topics", () => {
    const many = Array.from({ length: 14 }, (_, index) => point(`Point ${index}`, [`s${index}`]));
    const merged = mergeChunkSummaries({
      parts: [
        {
          topics: Array.from({ length: 13 }, (_, index) => topic(`Topic ${index}`, many)),
          nextSteps: [],
        },
      ],
      plan: [],
    });

    expect(merged.topics).toHaveLength(12);
    expect(merged.topics[0]?.items).toHaveLength(12);
  });
});

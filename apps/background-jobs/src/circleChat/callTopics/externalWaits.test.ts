import type { CallSummary } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { Option } from "effect";
import { askTopicIndex } from "#circleChat/callTopics/externalWaits";

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Security review and rollout",
  overview: { text: "The call covered the security review and the rollout.", cites: ["s1"] },
  purposes: ["sync"],
  counterpart: { name: "Northwind" },
  nextSteps: [],
  topics: [
    {
      title: "Security review",
      purpose: "review",
      items: [
        {
          _tag: "point",
          text: "Legal needs their answers first.",
          details: [],
          cites: ["s4", "s6"],
        },
      ],
    },
    {
      title: "Rollout plan",
      purpose: "sync",
      items: [{ _tag: "agreement", text: "Two teams start in November.", cites: ["s12", "s14"] }],
    },
  ],
};

describe("askTopicIndex", () => {
  it("lands an ask in the topic that cites its line", () => {
    expect(askTopicIndex({ summary: SUMMARY, seq: 14 })).toStrictEqual(Option.some(1));
  });

  it("lands an ask between topics in the topic with the nearest cited line, the earlier on a tie", () => {
    expect(askTopicIndex({ summary: SUMMARY, seq: 8 })).toStrictEqual(Option.some(0));
    expect(askTopicIndex({ summary: SUMMARY, seq: 11 })).toStrictEqual(Option.some(1));
    expect(askTopicIndex({ summary: SUMMARY, seq: 9 })).toStrictEqual(Option.some(0));
  });

  it("finds no topic when the summary has none", () => {
    expect(askTopicIndex({ summary: { ...SUMMARY, topics: [] }, seq: 3 })).toStrictEqual(
      Option.none(),
    );
  });
});

import type { CallSummaryTopic } from "@reintersect/calls";
import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import { matchTopic, topicAgreements } from "#circleChat/callTopics/match";

const liveIds = HashSet.make("post-live", "post-other");

describe("matchTopic", () => {
  it("picks the best confident hit among live conversations", () => {
    expect(
      matchTopic({
        index: 0,
        liveIds,
        hits: [
          { messageId: "topic-0", postId: "post-other", score: 0.82 },
          { messageId: "topic-0", postId: "post-live", score: 0.95 },
          { messageId: "topic-0", postId: "post-merged", score: 0.99 },
          { messageId: "topic-1", postId: "post-live", score: 0.97 },
        ],
      }),
    ).toEqual(Option.some("post-live"));
  });

  it("starts a conversation when nothing clears the bar", () => {
    expect(
      matchTopic({
        index: 0,
        liveIds,
        hits: [{ messageId: "topic-0", postId: "post-live", score: 0.6 }],
      }),
    ).toEqual(Option.none());
  });
});

describe("topicAgreements", () => {
  it("keeps only agreed items, addressed by transcript, topic and item", () => {
    const topic: CallSummaryTopic = {
      title: "Ship date",
      purpose: "decide",
      items: [
        { _tag: "point", text: "Copy is ready.", details: [], cites: ["s1"] },
        { _tag: "agreement", text: "Ship on Friday.", cites: ["s2"] },
      ],
    };

    expect(topicAgreements({ topic, index: 2, transcriptVersion: 1 })).toEqual([
      { itemId: "t1-2-1", statement: "Ship on Friday." },
    ]);
  });
});

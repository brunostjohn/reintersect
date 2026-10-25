import { describe, expect, it } from "vitest";
import { paneMemoTopic } from "./paneMemoTopic";

const SUMMARY = {
  version: 1,
  headline: "Hiring plan for Q1",
  gist: "The senior designer role opens next week.",
  topics: [
    { title: "Backend hire", summary: "The backend role waits for budget.", segmentSeqs: [0] },
    {
      title: "Senior designer hiring",
      summary: "The senior designer role opens next week.",
      segmentSeqs: [1],
    },
  ],
  items: [],
};

const memo = (senderMemberId: string, summary: unknown = SUMMARY) => ({
  commentId: "comment-memo",
  senderMemberId,
  summary,
  sender: { user: { firstName: "Test", lastName: "User 1" } },
});

describe("paneMemoTopic", () => {
  it("names who sent the memo, the topic it filed here and the message to go back to", () => {
    expect(
      paneMemoTopic({ voiceMemoTopicIndex: 1, voiceMemo: memo("member-sender") }, "member-me"),
    ).toEqual({
      messageId: "comment-memo",
      sender: { kind: "member", name: "Test User 1" },
      topic: SUMMARY.topics[1],
    });
  });

  it("says your memo when the viewer sent it", () => {
    expect(
      paneMemoTopic({ voiceMemoTopicIndex: 0, voiceMemo: memo("member-me") }, "member-me").sender,
    ).toEqual({ kind: "viewer" });
  });

  it("keeps the row without a topic when the summary is gone or the index is past it", () => {
    expect(
      paneMemoTopic({ voiceMemoTopicIndex: 4, voiceMemo: memo("member-sender") }, "member-me")
        .topic,
    ).toBeNull();
    expect(
      paneMemoTopic({ voiceMemoTopicIndex: 0, voiceMemo: memo("member-sender", null) }, "member-me")
        .topic,
    ).toBeNull();
  });

  it("falls back to a plain voice memo when the memo can't be read", () => {
    expect(paneMemoTopic({ voiceMemoTopicIndex: 0, voiceMemo: null }, "member-me")).toEqual({
      messageId: null,
      sender: { kind: "unknown" },
      topic: null,
    });
  });
});

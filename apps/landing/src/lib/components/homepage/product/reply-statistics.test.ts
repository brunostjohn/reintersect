import { describe, expect, it } from "vitest";
import { LEO, MAYA, SAM } from "./fixtures";
import { getVisibleReplyStatistics } from "./reply-statistics";

const replies = [
  { id: "design", author: LEO, timestamp: "12m", text: "Design", reactions: [] },
  { id: "engineering", author: SAM, timestamp: "8m", text: "Engineering", reactions: [] },
  { id: "product", author: MAYA, timestamp: "2m", text: "Product", reactions: [] },
];

describe("getVisibleReplyStatistics", () => {
  it("keeps the initial conversation empty", () => {
    expect(
      getVisibleReplyStatistics({
        replies,
        replyReveals: [0, 0, 0],
        nestedReply: { author: MAYA, progress: 0 },
        clarification: { author: SAM, progress: 0 },
      }),
    ).toEqual({ count: 0, commenters: [] });
  });

  it("counts visible roots, nested replies, and clarifications once", () => {
    expect(
      getVisibleReplyStatistics({
        replies,
        replyReveals: [1, 0, 0],
        nestedReply: { author: MAYA, progress: 1 },
        clarification: { author: SAM, progress: 1 },
      }),
    ).toEqual({ count: 3, commenters: [LEO, MAYA, SAM] });
  });

  it("preserves the source conversation's single Maya commenter", () => {
    expect(
      getVisibleReplyStatistics({
        replies: [
          {
            id: "source-agreement",
            author: MAYA,
            timestamp: "Tuesday",
            text: "Agreed",
            reactions: [],
          },
        ],
        replyReveals: [1],
      }),
    ).toEqual({ count: 1, commenters: [MAYA] });
  });

  it("ranks frequent commenters without duplicating their avatars", () => {
    expect(
      getVisibleReplyStatistics({
        replies,
        replyReveals: [1, 1, 1],
        nestedReply: { author: MAYA, progress: 1 },
        clarification: { author: SAM, progress: 1 },
      }),
    ).toEqual({ count: 5, commenters: [MAYA, SAM, LEO] });
  });
});

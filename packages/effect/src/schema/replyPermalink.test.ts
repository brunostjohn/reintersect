import { describe, expect, it } from "vitest";
import { formatReplyPermalinkHash, parseReplyPermalinkHash } from "./replyPermalink";

describe("reply permalinks", () => {
  it("formats and parses a parent reply", () => {
    const hash = formatReplyPermalinkHash({ replyId: "reply123" });

    expect(hash).toBe("#reply-reply123");
    expect(parseReplyPermalinkHash(hash)).toStrictEqual({
      kind: "reply",
      replyId: "reply123",
    });
  });

  it("formats and parses a subreply", () => {
    const hash = formatReplyPermalinkHash({
      parentReplyId: "parent123",
      replyId: "child123",
    });

    expect(hash).toBe("#reply-parent123-subreply-child123");
    expect(parseReplyPermalinkHash(hash)).toStrictEqual({
      kind: "subreply",
      parentReplyId: "parent123",
      replyId: "child123",
    });
  });

  it.each([
    "",
    "#reply-",
    "#reply-parent-subreply-",
    "#legacy-comment-id",
  ])("ignores unsupported hash %s", (hash) => {
    expect(parseReplyPermalinkHash(hash)).toBeUndefined();
  });
});

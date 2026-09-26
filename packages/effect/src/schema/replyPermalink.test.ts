import { describe, expect, it } from "vitest";
import {
  formatAgentMessagePermalinkHash,
  formatConversationPermalinkHash,
  formatDecisionPermalinkHash,
  formatMessagePermalinkHash,
  formatNotificationPermalinkHash,
  formatReplyPermalinkHash,
  parseDecisionPermalinkHash,
  parsePermalinkHash,
  parseReplyPermalinkHash,
} from "./replyPermalink";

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

  it.each(["", "#reply-", "#reply-parent-subreply-", "#legacy-comment-id"])(
    "ignores unsupported hash %s",
    (hash) => {
      expect(parseReplyPermalinkHash(hash)).toBeUndefined();
    },
  );
});

describe("permalink hash union", () => {
  it("parses reply shapes through the union", () => {
    expect(parsePermalinkHash("#reply-parent123-subreply-child123")).toStrictEqual({
      kind: "subreply",
      parentReplyId: "parent123",
      replyId: "child123",
    });
  });

  it("formats and parses a conversation target", () => {
    const hash = formatConversationPermalinkHash("post123");

    expect(hash).toBe("#conversation-post123");
    expect(parsePermalinkHash(hash)).toStrictEqual({ kind: "conversation", postId: "post123" });
  });

  it("formats and parses a message target", () => {
    const hash = formatMessagePermalinkHash("msg123");

    expect(hash).toBe("#message-msg123");
    expect(parsePermalinkHash(hash)).toStrictEqual({ kind: "message", messageId: "msg123" });
  });

  it("formats and parses a notification target", () => {
    const hash = formatNotificationPermalinkHash("notif123");

    expect(hash).toBe("#notification-notif123");
    expect(parsePermalinkHash(hash)).toStrictEqual({
      kind: "notification",
      notificationId: "notif123",
    });
  });

  it("formats and parses an agent message target", () => {
    const hash = formatAgentMessagePermalinkHash("agentmsg123");

    expect(hash).toBe("#agent-agentmsg123");
    expect(parsePermalinkHash(hash)).toStrictEqual({
      kind: "agentMessage",
      messageId: "agentmsg123",
    });
  });

  it.each(["", "#conversation-", "#message-", "#notification-", "#agent-", "#other-id"])(
    "ignores unsupported hash %s",
    (hash) => {
      expect(parsePermalinkHash(hash)).toBeUndefined();
    },
  );
});

describe("decision permalinks", () => {
  it("round trips a decision id through its hash", () => {
    expect(formatDecisionPermalinkHash("dec_1")).toBe("#decision-dec_1");
    expect(parseDecisionPermalinkHash(formatDecisionPermalinkHash("dec_1"))).toBe("dec_1");
  });

  it.each(["", "#decision-", "#reply-dec_1", "decision-dec_1"])("ignores %s", (hash) => {
    expect(parseDecisionPermalinkHash(hash)).toBeUndefined();
  });
});

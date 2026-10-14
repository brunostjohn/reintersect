import { describe, expect, it } from "vitest";
import {
  formatAgentMessagePermalinkHash,
  formatAssetPermalinkHash,
  formatChatMessagePermalinkHash,
  formatConversationPermalinkHash,
  formatDecisionPermalinkHash,
  formatMessagePermalinkHash,
  formatNotificationPermalinkHash,
  formatReplyPermalinkHash,
  parseAssetPermalinkHash,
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

  it("formats and parses a circle chat message target", () => {
    const hash = formatChatMessagePermalinkHash("chatmsg123");

    expect(hash).toBe("#chat-chatmsg123");
    expect(parsePermalinkHash(hash)).toStrictEqual({
      kind: "chatMessage",
      messageId: "chatmsg123",
    });
  });

  it.each(["", "#conversation-", "#message-", "#notification-", "#agent-", "#chat-", "#other-id"])(
    "ignores unsupported hash %s",
    (hash) => {
      expect(parsePermalinkHash(hash)).toBeUndefined();
    },
  );
});

describe("asset permalinks", () => {
  it("formats and parses a file on a conversation with its page", () => {
    const hash = formatAssetPermalinkHash({ fileUploadId: "file123", page: 3 });

    expect(hash).toBe("#asset-file123-p3");
    expect(parsePermalinkHash(hash)).toStrictEqual({
      kind: "asset",
      fileUploadId: "file123",
      page: 3,
    });
  });

  it("formats and parses a file without a page", () => {
    const hash = formatAssetPermalinkHash({ fileUploadId: "file123" });

    expect(hash).toBe("#asset-file123");
    expect(parsePermalinkHash(hash)).toStrictEqual({ kind: "asset", fileUploadId: "file123" });
  });

  it("formats and parses a file inside a reply", () => {
    const hash = formatAssetPermalinkHash({ fileUploadId: "file123", page: 12, replyId: "reply1" });

    expect(hash).toBe("#reply-reply1-asset-file123-p12");
    expect(parsePermalinkHash(hash)).toStrictEqual({
      kind: "asset",
      fileUploadId: "file123",
      page: 12,
      replyId: "reply1",
    });
  });

  it("formats and parses a file inside a subreply", () => {
    const hash = formatAssetPermalinkHash({
      fileUploadId: "file123",
      parentReplyId: "parent1",
      replyId: "child1",
    });

    expect(hash).toBe("#reply-parent1-subreply-child1-asset-file123");
    expect(parseAssetPermalinkHash(hash)).toStrictEqual({
      kind: "asset",
      fileUploadId: "file123",
      parentReplyId: "parent1",
      replyId: "child1",
    });
  });

  it("keeps the reply target readable from a reply asset hash", () => {
    expect(parseReplyPermalinkHash("#reply-reply1-asset-file123-p2")).toStrictEqual({
      kind: "reply",
      replyId: "reply1",
    });
  });

  it.each(["#asset-", "#reply--asset-file123", "#reply-reply1-asset-"])(
    "ignores unsupported asset hash %s",
    (hash) => {
      expect(parseAssetPermalinkHash(hash)).toBeUndefined();
    },
  );

  it("never reads a zero page", () => {
    expect(parseAssetPermalinkHash("#asset-file123-p0")).toStrictEqual({
      kind: "asset",
      fileUploadId: "file123-p0",
    });
  });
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

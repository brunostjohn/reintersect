import type { DecisionConversation } from "#conversation/schemas";
import { describe, expect, it } from "@effect/vitest";
import { buildExtractionConversationProjection } from "#extraction/promptProjection";

const conversation = {
  schemaVersion: "1",
  conversationId: "conversation-1",
  referenceTime: "2026-08-25T18:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: "reply-1",
  resolution: { resolverMemberId: "member-1", mode: "reply_and_resolve" },
  title: [{ type: "text", text: "Release plan" }],
  members: [
    { memberId: "member-1", displayName: "Austin" },
    { memberId: "member-2", displayName: "Bruno" },
  ],
  messages: [
    {
      messageId: "post-1",
      kind: "post",
      authorMemberId: "member-2",
      parentMessageId: null,
      createdAt: "2026-08-25T17:00:00.000Z",
      content: [{ type: "text", text: "Should we ship today?" }],
    },
    {
      messageId: "reply-1",
      kind: "reply",
      authorMemberId: "member-1",
      parentMessageId: "post-1",
      createdAt: "2026-08-25T17:30:00.000Z",
      content: [{ type: "text", text: "Let's ship it." }],
    },
    {
      messageId: "decision-1",
      kind: "resolution_note",
      authorMemberId: "member-1",
      parentMessageId: "post-1",
      createdAt: "2026-08-25T17:45:00.000Z",
      content: [{ type: "text", text: "Wait for the status page first." }],
    },
  ],
} satisfies DecisionConversation;

describe("extraction conversation projection", () => {
  it("projects optional closeout sources without exposing the stored resolution mode", () => {
    const projected = buildExtractionConversationProjection(conversation);

    expect(projected.resolution).toEqual({
      resolverMemberId: "member-1",
      reply: { messageId: "reply-1" },
      note: {
        messageId: "decision-1",
        content: [{ type: "text", text: "Wait for the status page first." }],
      },
    });
    expect(projected.replies).toEqual([
      expect.objectContaining({ messageId: "reply-1", content: conversation.messages[1]?.content }),
    ]);
    expect(projected).not.toHaveProperty("anchorMessageId");
    expect(projected.resolution).not.toHaveProperty("mode");
  });

  it("represents a direct resolution by omitting both optional closeout sources", () => {
    const projected = buildExtractionConversationProjection({
      ...conversation,
      anchorMessageId: null,
      resolution: { resolverMemberId: "member-1", mode: "resolve" },
      messages: conversation.messages.slice(0, 2),
    });

    expect(projected.resolution).toEqual({ resolverMemberId: "member-1" });
  });
});

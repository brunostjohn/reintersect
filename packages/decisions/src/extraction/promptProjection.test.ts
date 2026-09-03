import type { DecisionConversation } from "#conversation/schemas";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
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
      content: [
        { type: "text", text: "Should we ship today, " },
        { type: "personMention", memberId: "member-1" },
        { type: "text", text: "?" },
      ],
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
      content: [
        { type: "text", text: "Wait for the status page first, " },
        { type: "personMention", memberId: "member-2" },
        { type: "text", text: "." },
      ],
    },
  ],
} satisfies DecisionConversation;

describe("extraction conversation projection", () => {
  it("projects optional closeout sources without exposing the stored resolution mode", () => {
    const projected = buildExtractionConversationProjection(conversation).modelInput;

    expect(projected.resolution).toEqual({
      resolverMemberId: "m1",
      reply: { messageId: "reply-1" },
      note: {
        messageId: "decision-1",
        content: [
          { type: "text", text: "Wait for the status page first, " },
          { type: "personMention", memberId: "m2" },
          { type: "text", text: "." },
        ],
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
    }).modelInput;

    expect(projected.resolution).toEqual({ resolverMemberId: "m1" });
  });

  it("replaces every member reference with a directory-ordered handle", () => {
    const projected = buildExtractionConversationProjection(conversation).modelInput;

    expect(projected.members).toEqual([
      { memberId: "m1", displayName: "Austin" },
      { memberId: "m2", displayName: "Bruno" },
    ]);
    expect(projected.post.authorMemberId).toBe("m2");
    expect(projected.post.content).toEqual([
      { type: "text", text: "Should we ship today, " },
      { type: "personMention", memberId: "m1" },
      { type: "text", text: "?" },
    ]);
    expect(projected.replies[0]?.authorMemberId).toBe("m1");
    expect(JSON.stringify(projected)).not.toContain("member-1");
    expect(JSON.stringify(projected)).not.toContain("member-2");
  });

  it("returns a sealed registry mapping each handle back to its stored member", () => {
    const { handles } = buildExtractionConversationProjection(conversation);

    expect(handles.resolve("member", "m1")).toEqual(
      Option.some({ kind: "member", memberId: "member-1" }),
    );
    expect(handles.resolve("member", "m2")).toEqual(
      Option.some({ kind: "member", memberId: "member-2" }),
    );
    expect(handles.resolve("member", "m3")).toEqual(Option.none());
    expect(() =>
      handles.intern({
        kind: "member",
        identity: "member-3",
        value: { kind: "member", memberId: "member-3" },
      }),
    ).toThrow("sealed");
  });

  it("assigns identical handles when the same conversation is projected again", () => {
    const first = buildExtractionConversationProjection(conversation);
    const second = buildExtractionConversationProjection(conversation);

    expect(second.modelInput).toEqual(first.modelInput);
    expect(second.handles.entries()).toEqual(first.handles.entries());
  });
});

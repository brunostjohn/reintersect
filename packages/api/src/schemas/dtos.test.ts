import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectConversationSchema, ReintersectIdentitySchema } from "./dtos";

const document = { type: "doc", content: [{ type: "paragraph" }] };

describe("Reintersect DTO schemas", () => {
  it("decodes minimal DTOs and wire dates", () => {
    const conversation = Schema.decodeUnknownSync(ReintersectConversationSchema)({
      id: "conversation-id",
      circleId: "circle-id",
      title: document,
      content: document,
      author: { id: "member-id", displayName: "Ada", avatarUrl: null },
      replyCount: 3,
      createdAt: "2026-07-17T12:00:00.000Z",
      updatedAt: "2026-07-17T13:00:00.000Z",
    });

    expect(conversation.title).toEqual(document);
    expect(conversation.createdAt).toBeInstanceOf(Date);
  });

  it("rejects fields outside the minimal identity contract", () => {
    expect(() =>
      Schema.decodeUnknownSync(ReintersectIdentitySchema)({
        userId: "user-id",
        memberId: "member-id",
        workspaceId: "workspace-id",
        access: "read",
        email: "private@example.com",
      }),
    ).toThrow();
  });
});

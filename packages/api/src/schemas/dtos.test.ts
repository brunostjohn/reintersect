import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ReintersectCircleSchema,
  ReintersectConversationPageSchema,
  ReintersectConversationSchema,
  ReintersectIdentitySchema,
} from "./dtos";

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

  it("drops additive top-level response fields", () => {
    expect(
      Schema.decodeUnknownSync(ReintersectIdentitySchema)({
        userId: "user-id",
        memberId: "member-id",
        workspaceId: "workspace-id",
        access: "read",
        futureField: "new server data",
      }),
    ).toEqual({
      userId: "user-id",
      memberId: "member-id",
      workspaceId: "workspace-id",
      access: "read",
    });
  });

  it("decodes nullable circle descriptions up to 500 characters", () => {
    const circle = Schema.decodeUnknownSync(ReintersectCircleSchema)({
      id: "circle-id",
      name: "Product",
      description: "Product decisions and planning",
      emoji: "🧭",
      slug: "product",
      imageUrl: null,
    });

    expect(circle.description).toBe("Product decisions and planning");
    expect(
      Schema.decodeUnknownSync(ReintersectCircleSchema)({
        id: "circle-id",
        name: "Product",
        description: "x".repeat(500),
        emoji: "🧭",
        slug: "product",
        imageUrl: null,
      }).description,
    ).toHaveLength(500);
    expect(() =>
      Schema.decodeUnknownSync(ReintersectCircleSchema)({
        id: "circle-id",
        name: "Product",
        description: "x".repeat(501),
        emoji: "🧭",
        slug: "product",
        imageUrl: null,
      }),
    ).toThrow();
  });

  it.each([
    {
      userId: "user-id",
      memberId: "member-id",
      workspaceId: "workspace-id",
      access: "future-access",
    },
    {
      userId: "user-id",
      memberId: 42,
      workspaceId: "workspace-id",
      access: "read",
    },
    {
      userId: "user-id",
      memberId: "member-id",
      workspaceId: "workspace-id",
    },
  ])("rejects incompatible known response fields", (value) => {
    expect(() => Schema.decodeUnknownSync(ReintersectIdentitySchema)(value)).toThrow();
  });

  it("recursively drops additive page, item, and nested response fields", () => {
    const decoded = Schema.decodeUnknownSync(ReintersectConversationPageSchema)({
      items: [
        {
          id: "conversation-id",
          circleId: "circle-id",
          title: document,
          author: {
            id: "member-id",
            displayName: "Ada",
            avatarUrl: null,
            futureAuthorField: true,
          },
          replyCount: 3,
          createdAt: "2026-07-17T12:00:00.000Z",
          updatedAt: "2026-07-17T13:00:00.000Z",
          futureItemField: true,
        },
      ],
      nextCursor: null,
      futurePageField: true,
    });

    expect(decoded).toEqual({
      items: [
        {
          id: "conversation-id",
          circleId: "circle-id",
          title: document,
          author: { id: "member-id", displayName: "Ada", avatarUrl: null },
          replyCount: 3,
          createdAt: new Date("2026-07-17T12:00:00.000Z"),
          updatedAt: new Date("2026-07-17T13:00:00.000Z"),
        },
      ],
      nextCursor: null,
    });
  });
});

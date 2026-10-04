import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ReintersectCircleSchema,
  ReintersectConversationPageSchema,
  ReintersectConversationSchema,
  ReintersectIdentitySchema,
  ReintersectPublicAuthorSchema,
} from "./dtos";

const document = { type: "doc", content: [{ type: "paragraph" }] };
const memberAuthor = {
  id: "member-id",
  kind: "member",
  displayName: "Ada",
  avatarUrl: null,
  appStream: null,
};

describe("Reintersect DTO schemas", () => {
  it("decodes minimal DTOs and wire dates", () => {
    const conversation = Schema.decodeUnknownSync(ReintersectConversationSchema)({
      id: "conversation-id",
      circleId: "circle-id",
      title: document,
      content: document,
      author: memberAuthor,
      replyCount: 3,
      createdAt: "2026-07-17T12:00:00.000Z",
      updatedAt: "2026-07-17T13:00:00.000Z",
    });

    expect(conversation.title).toEqual(document);
    expect(conversation.createdAt).toBeInstanceOf(Date);
  });

  it("decodes app authors with their stream", () => {
    const appAuthor = {
      id: "actor-id",
      kind: "app",
      displayName: "Deploy bot",
      avatarUrl: "https://example.com/bot.png",
      appStream: { id: "stream-id", name: "GitHub" },
    };

    expect(Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)(appAuthor)).toEqual(appAuthor);
    expect(() =>
      Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)({ ...appAuthor, kind: "bot" }),
    ).toThrow();
  });

  it("decodes agent authors and rejects unknown author kinds", () => {
    const agentAuthor = {
      id: "reintersect",
      kind: "agent",
      displayName: "Reintersect",
      avatarUrl: null,
      appStream: null,
    };

    expect(Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)(agentAuthor)).toEqual(
      agentAuthor,
    );
    expect(() =>
      Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)({ ...agentAuthor, kind: "robot" }),
    ).toThrow();
  });

  it("decodes external authors with the workspace they wrote from", () => {
    const externalAuthor = {
      id: "actor-id",
      kind: "external",
      displayName: "Aaron Boodman",
      avatarUrl: "https://avatars.slack-edge.com/aaron.png",
      appStream: null,
      workspaceName: "Rocicorp",
    };

    expect(Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)(externalAuthor)).toEqual(
      externalAuthor,
    );
    expect(Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)(memberAuthor)).toEqual(
      memberAuthor,
    );
    expect(() =>
      Schema.decodeUnknownSync(ReintersectPublicAuthorSchema)({
        ...externalAuthor,
        workspaceName: " ",
      }),
    ).toThrow();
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
          author: { ...memberAuthor, futureAuthorField: true },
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
          author: memberAuthor,
          replyCount: 3,
          createdAt: new Date("2026-07-17T12:00:00.000Z"),
          updatedAt: new Date("2026-07-17T13:00:00.000Z"),
        },
      ],
      nextCursor: null,
    });
  });
});

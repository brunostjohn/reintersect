import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { loadAgentConversationMessageDocuments } from "./agentConversationMessageDocuments";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CONVERSATION = {
  assistantMessages: [
    {
      createdAt: new Date("2026-09-10T08:01:00.000Z"),
      id: "assistant-1",
      message: { parts: [{ type: "text", text: "The replica is caught up." }] },
    },
  ],
  deletedAt: null,
  id: "conversation-1",
  memberId: "member-owner",
  organizationId: "org-1",
  sharedWithCircles: [{ teamId: "circle-1" }],
  sharedWithMembers: [{ memberId: "member-shared" }],
  title: "Replica lag",
  userMessages: [
    {
      authorId: "member-owner",
      content: paragraph("How far behind is the replica?"),
      createdAt: CREATED_AT,
      id: "user-1",
    },
  ],
};

const makePrismaLayer = (conversation: unknown) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: { findUnique: vi.fn(() => Effect.succeed(conversation)) },
  } as never);

describe("loadAgentConversationMessageDocuments", () => {
  it.effect("derives one document per person and agent message", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents).toEqual([
        {
          id: "agent_user-1",
          orgId: "org-1",
          conversationKind: "agent",
          conversationId: "conversation-1",
          memberIds: ["member-owner", "member-shared"],
          circleIds: ["circle-1"],
          authorMemberId: "member-owner",
          role: "person",
          text: "How far behind is the replica?",
          createdAt: Math.floor(CREATED_AT.getTime() / 1000),
          title: "Replica lag",
          parentReplyId: null,
        },
        {
          id: "agent_assistant-1",
          orgId: "org-1",
          conversationKind: "agent",
          conversationId: "conversation-1",
          memberIds: ["member-owner", "member-shared"],
          circleIds: ["circle-1"],
          authorMemberId: null,
          role: "agent",
          text: "The replica is caught up.",
          createdAt: Math.floor(new Date("2026-09-10T08:01:00.000Z").getTime() / 1000),
          title: "Replica lag",
          parentReplyId: null,
        },
      ]);
    }).pipe(Effect.provide(makePrismaLayer(CONVERSATION))),
  );

  it.effect("indexes an untitled conversation with an empty title", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents.map(({ title }) => title)).toEqual(["", ""]);
    }).pipe(Effect.provide(makePrismaLayer({ ...CONVERSATION, title: null }))),
  );

  it.effect("skips a message whose indexable text is empty", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents.map(({ id }) => id)).toEqual(["agent_assistant-1"]);
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          ...CONVERSATION,
          userMessages: [{ ...CONVERSATION.userMessages[0], content: paragraph("   ") }],
        }),
      ),
    ),
  );

  it.effect("returns no documents for a deleted conversation", () =>
    Effect.gen(function* () {
      expect(yield* loadAgentConversationMessageDocuments("conversation-1")).toEqual([]);
    }).pipe(Effect.provide(makePrismaLayer({ ...CONVERSATION, deletedAt: CREATED_AT }))),
  );

  it.effect("returns no documents for a missing conversation", () =>
    Effect.gen(function* () {
      expect(yield* loadAgentConversationMessageDocuments("conversation-1")).toEqual([]);
    }).pipe(Effect.provide(makePrismaLayer(null))),
  );
});

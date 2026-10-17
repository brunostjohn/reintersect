import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, PosthogTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { syncAgentConversationMessagesToMeilisearch } from "./syncAgentConversationMessagesToMeilisearch";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CONVERSATION = {
  assistantMessages: [],
  conversationType: "reintersect",
  createdAt: CREATED_AT,
  deletedAt: null,
  id: "conversation-1",
  memberId: "member-owner",
  state: { messageCount: 1 },
  organizationId: "org-1",
  participants: [],
  purpose: "chat",
  sharedWithCircles: [],
  sharedWithMembers: [],
  title: "Replica lag",
  updatedAt: CREATED_AT,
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

const testLayer = (conversation: unknown) =>
  Layer.mergeAll(makePrismaLayer(conversation), MeilisearchTestLayer, PosthogTestLayer);

describe("syncAgentConversationMessagesToMeilisearch", () => {
  it.effect("upserts the conversation and removes the documents it no longer owns", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAgentConversationMessagesToMeilisearch({ conversationId: "conversation-1" });

      expect((yield* meilisearch.getAgentMessages).added).toEqual([
        expect.objectContaining({ id: "agent_user-1", conversationId: "conversation-1" }),
      ]);
      expect((yield* meilisearch.getAgentMessages).deletedByFilter).toEqual([
        { filter: 'conversationId = "conversation-1" AND id NOT IN ["agent_user-1"]' },
      ]);
      expect((yield* meilisearch.getAgentConversations).added).toEqual([
        {
          id: "conversation-1",
          orgId: "org-1",
          ownerMemberId: "member-owner",
          title: "Replica lag",
          summary: "How far behind is the replica?",
          memberIds: ["member-owner"],
          circleIds: [],
          messageIds: ["agent_user-1"],
          messageCount: 1,
          agentKind: "reintersect",
          purpose: "chat",
          createdAt: Math.floor(CREATED_AT.getTime() / 1000),
          updatedAt: Math.floor(CREATED_AT.getTime() / 1000),
        },
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0]);
    }).pipe(Effect.provide(testLayer(CONVERSATION))),
  );

  it.effect("deletes every document of a deleted conversation by filter", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAgentConversationMessagesToMeilisearch({ conversationId: "conversation-1" });

      expect((yield* meilisearch.getAgentMessages).added).toEqual([]);
      expect((yield* meilisearch.getAgentMessages).deletedByFilter).toEqual([
        { filter: 'conversationId = "conversation-1"' },
      ]);
      expect((yield* meilisearch.getAgentConversations).added).toEqual([]);
      expect((yield* meilisearch.getAgentConversations).deleted).toEqual(["conversation-1"]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
    }).pipe(Effect.provide(testLayer({ ...CONVERSATION, deletedAt: CREATED_AT }))),
  );

  it.effect("deletes every document of a conversation whose row is gone", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAgentConversationMessagesToMeilisearch({ conversationId: "conversation-1" });

      expect((yield* meilisearch.getAgentMessages).deletedByFilter).toEqual([
        { filter: 'conversationId = "conversation-1"' },
      ]);
      expect((yield* meilisearch.getAgentConversations).deleted).toEqual(["conversation-1"]);
    }).pipe(Effect.provide(testLayer(null))),
  );
});

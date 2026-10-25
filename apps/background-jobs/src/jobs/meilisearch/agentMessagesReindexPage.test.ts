import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  loadLiveAgentMessageDocumentIds,
  makeAgentMessageDocumentsPageLoader,
} from "./agentMessagesReindexPage";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const EVENT = {
  assistantMessage: null,
  conversation: {
    id: "conversation-1",
    memberId: "member-owner",
    organizationId: "org-1",
    participants: [],
    sharedWithCircles: [],
    sharedWithMembers: [],
    title: "Replica lag",
  },
  id: "event-1",
  userMessage: {
    authorId: "member-owner",
    content: paragraph("How far behind is the replica?"),
    createdAt: CREATED_AT,
    id: "user-1",
  },
};

const ASSISTANT_EVENT = {
  ...EVENT,
  assistantMessage: {
    createdAt: CREATED_AT,
    id: "assistant-1",
    segments: [{ part: { type: "text", text: "It caught up at nine." } }],
  },
  id: "event-2",
  userMessage: null,
};

const findEvents = vi.fn(() => Effect.succeed([EVENT, ASSISTANT_EVENT]));

const POST = {
  authorId: "member-1",
  content: paragraph("The replica fell behind overnight."),
  createdAt: CREATED_AT,
  id: "post-1",
  team: { id: "circle-1", orgId: "org-1" },
  title: paragraph("Replica lag"),
};

const REPLY = {
  authorId: "member-2",
  content: paragraph("Alerting is live now."),
  createdAt: CREATED_AT,
  id: "reply-1",
  post: { id: "post-1", team: { id: "circle-1", orgId: "org-1" }, title: paragraph("Replica lag") },
  repliesToId: null,
  voiceMemos: [],
};

const PrismaLayer = Layer.succeed(PrismaService, {
  memberAgentConversationAssistantMessage: { findMany: vi.fn(() => Effect.succeed([])) },
  memberAgentConversationEvent: { findMany: findEvents },
  memberAgentConversationUserMessage: {
    findMany: vi.fn(() => Effect.succeed([{ id: "user-1" }])),
  },
  teamMessageBoardPost: { findMany: vi.fn(() => Effect.succeed([POST])) },
  teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([REPLY])) },
} as never);

const testLayer = Layer.mergeAll(PrismaLayer, PosthogTestLayer);

describe("makeAgentMessageDocumentsPageLoader", () => {
  it.effect("walks the agent events, then the posts, then the replies", () =>
    Effect.gen(function* () {
      const loadPage = yield* makeAgentMessageDocumentsPageLoader();

      const events = yield* loadPage(Option.none());
      const posts = yield* loadPage(events.nextCursor);
      const replies = yield* loadPage(posts.nextCursor);

      expect(events.documents.map(({ id }) => id)).toEqual(["agent_user-1", "agent_assistant-1"]);
      expect(events.documents[1]?.text).toBe("It caught up at nine.");
      expect(findEvents).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ parentId: null }) }),
      );
      expect(events.nextCursor).toEqual(Option.some("p:"));
      expect(posts.documents.map(({ id }) => id)).toEqual(["post_post-1"]);
      expect(posts.nextCursor).toEqual(Option.some("r:"));
      expect(replies.documents.map(({ id }) => id)).toEqual(["reply_reply-1"]);
      expect(replies.nextCursor).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps reading one source while its page is full", () =>
    Effect.gen(function* () {
      const loadPage = yield* makeAgentMessageDocumentsPageLoader();

      const events = yield* loadPage(Option.none());

      expect(events.nextCursor).toEqual(Option.some("e:event-250"));
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, {
            memberAgentConversationEvent: {
              findMany: vi.fn(() =>
                Effect.succeed(
                  Array.from({ length: 250 }, (_, index) => ({
                    ...EVENT,
                    id: `event-${index + 1}`,
                    userMessage: { ...EVENT.userMessage, id: `user-${index + 1}` },
                  })),
                ),
              ),
            },
          } as never),
          PosthogTestLayer,
        ),
      ),
    ),
  );
});

describe("loadLiveAgentMessageDocumentIds", () => {
  it.effect("keeps only the ids whose rows still exist", () =>
    Effect.gen(function* () {
      expect(
        yield* loadLiveAgentMessageDocumentIds([
          "agent_user-1",
          "agent_user-gone",
          "post_post-1",
          "reply_reply-1",
        ]),
      ).toEqual(["agent_user-1", "post_post-1", "reply_reply-1"]);
    }).pipe(Effect.provide(testLayer)),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import {
  BRUNO_MEMBER_ID,
  brunoContext,
  createAllDbsLayer,
  seedConversation,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { Audience, ToolAudience } from "./audience";
import { ReadConversationLive } from "./readConversation";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const at = (minute: number) => new Date(`2026-09-01T10:${String(minute).padStart(2, "0")}:00.000Z`);

interface IdFilter {
  readonly where: { readonly id?: { readonly in: ReadonlyArray<string> } };
}

const withIds = <Row extends { readonly id: string }>(rows: ReadonlyArray<Row>) =>
  vi.fn(({ where }: IdFilter) =>
    Effect.succeed(where.id ? rows.filter((row) => where.id?.in.includes(row.id)) : rows),
  );

const USER_MESSAGES = [
  { id: "message-1", createdAt: at(1), content: textDocument("What did we settle on?") },
  { id: "message-3", createdAt: at(3), content: textDocument("And the rollback?") },
  { id: "message-5", createdAt: at(5), content: textDocument("Thanks.") },
].map((row) => ({
  ...row,
  attachments: [],
  author: { id: "member-ada", user: { firstName: "Ada", lastName: "Lovelace", name: null } },
}));

const ASSISTANT_MESSAGES = [
  {
    id: "message-2",
    createdAt: at(2),
    attachments: [],
    segments: [{ part: { type: "text", text: "Deploy from dev." } }],
  },
  {
    id: "message-4",
    createdAt: at(4),
    attachments: [],
    segments: [{ part: { type: "text", text: "Roll back with the previous tag." } }],
  },
];

const agentLayer = (conversation: unknown) => {
  const findConversation = vi.fn(() => Effect.succeed(conversation));
  const findUsers = withIds(USER_MESSAGES);
  const findAssistants = withIds(ASSISTANT_MESSAGES);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    MemorySchedulingNoop,
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({ capture: () => Effect.void }),
    } as never),
    Layer.succeed(PrismaService, {
      call: { findFirst: () => Effect.succeed(null) },
      memberAgentConversation: { findFirst: findConversation },
      memberAgentConversationAssistantMessage: {
        findMany: findAssistants,
        findFirst: ({ where }: { where: { id: string } }) =>
          Effect.succeed(ASSISTANT_MESSAGES.find(({ id }) => id === where.id) ?? null),
      },
      memberAgentConversationUserMessage: {
        findMany: findUsers,
        findFirst: ({ where }: { where: { id: string } }) =>
          Effect.succeed(USER_MESSAGES.find(({ id }) => id === where.id) ?? null),
      },
      teamMessageBoardPost: { findUnique: () => Effect.succeed(null) },
      teamMessageBoardPostComment: { findMany: () => Effect.succeed([]) },
    } as never),
  );

  return { findConversation, findUsers, findAssistants, layer };
};

const AGENT_CONVERSATION = {
  id: "conversation-1",
  title: "Deploy plan",
  createdAt: at(1),
  _count: { assistantMessages: ASSISTANT_MESSAGES.length, userMessages: USER_MESSAGES.length },
};

describe("ReadConversation agent chats", () => {
  it.effect("keeps the caller, workspace, sharing and top-level access predicate", () => {
    const { findConversation, findUsers, findAssistants, layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({
      conversationId: "conversation-1",
      position: { kind: "latest" },
    }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(findConversation).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                id: "conversation-1",
                deletedAt: null,
                parentId: null,
                organizationId: SUBJECT.orgId,
                OR: [
                  { memberId: SUBJECT.memberId },
                  { participants: { some: { memberId: SUBJECT.memberId } } },
                  { sharedWithMembers: { some: { memberId: SUBJECT.memberId } } },
                  { sharedWithCircles: { some: { team: activeCircleWhere(SUBJECT) } } },
                ],
              },
            }),
          );
          expect(findConversation.mock.calls[0]).toEqual([
            expect.objectContaining({
              select: {
                id: true,
                title: true,
                createdAt: true,
                _count: { select: { assistantMessages: true, userMessages: true } },
              },
            }),
          ]);
          for (const findMany of [findUsers, findAssistants]) {
            expect(findMany).toHaveBeenNthCalledWith(
              1,
              expect.objectContaining({
                take: 21,
                select: { id: true, createdAt: true },
              }),
            );
            expect(findMany).toHaveBeenNthCalledWith(
              2,
              expect.objectContaining({
                where: {
                  conversationId: "conversation-1",
                  id: { in: ["message-1", "message-2", "message-3", "message-4", "message-5"] },
                },
              }),
            );
          }
          expect(result).toMatchObject({
            id: "conversation-1",
            kind: "agent",
            title: "Deploy plan",
            url: `${appUrl}/agents/conversation-1`,
            messageCount: 5,
            circle: null,
          });
          expect(result.messages?.[0]).toMatchObject({
            id: "message-1",
            authorMemberId: "member-ada",
            content: "What did we settle on?",
          });
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("rejects foreign message cursors rather than returning an unrelated window", () => {
    const { layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({
      conversationId: "conversation-1",
      position: { kind: "around", messageId: "agent_foreign" },
    }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => expect(error._tag).toBe("InvalidConversationMessageCursorError")),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("does not expose a caller's private chat to a pair audience", () => {
    const { findConversation, layer } = agentLayer(AGENT_CONVERSATION);

    return ReadConversationLive({
      conversationId: "conversation-1",
      position: { kind: "latest" },
    }).pipe(
      Effect.provideService(
        ToolAudience,
        Audience.Pair({ memberIds: ["a", "b"], allowedCircleIds: [], sourceMessageId: "source" }),
      ),
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error._tag).toBe("ConversationNotFoundError");
          expect(findConversation).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("requires an agent chat to be shared with the circle audience", () => {
    const { findConversation, layer } = agentLayer(null);

    return ReadConversationLive({
      conversationId: "conversation-1",
      position: { kind: "latest" },
    }).pipe(
      Effect.provideService(
        ToolAudience,
        Audience.Circle({
          circleId: "circle-1",
          allowedCircleIds: ["circle-1"],
          sourcePostId: "source",
          sourceReplyId: Option.none(),
        }),
      ),
      Effect.flip,
      Effect.tap(() =>
        Effect.sync(() =>
          expect(findConversation).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                sharedWithCircles: { some: { teamId: { in: ["circle-1"] } } },
              }),
            }),
          ),
        ),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("directs missing and call IDs to the appropriate advertised tools", () => {
    const { layer } = agentLayer(null);

    return ReadConversationLive({ conversationId: "call-1", position: { kind: "latest" } }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() =>
          expect(error).toMatchObject({
            _tag: "ConversationNotFoundError",
            guidance: expect.stringContaining(
              "Check the ID with SearchReintersect or GetConversations.",
            ),
          }),
        ),
      ),
      Effect.provide(layer),
    );
  });
});

describe("ReadConversation against the database", () => {
  it.effect(
    "reads the owner's chat but rejects another workspace, other members, deleted and child chats",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        yield* db.memberAgentConversationUserMessage.create({
          data: {
            id: "read-conversation-message",
            conversationId,
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("What did we settle on?"),
            createdAt: at(1),
          },
        });
        const read = ReadConversationLive({ conversationId, position: { kind: "start" } });
        const conversation = yield* read.pipe(Effect.provideService(CurrentUser, brunoContext));
        expect(conversation.messages).toEqual([
          expect.objectContaining({
            id: "read-conversation-message",
            authorMemberId: BRUNO_MEMBER_ID,
            authorName: "Bruno St John",
            content: "What did we settle on?",
          }),
        ]);
        for (const subject of [
          { ...brunoContext, orgId: "another-workspace" },
          { ...brunoContext, memberId: "another-member" },
        ]) {
          const error = yield* read.pipe(Effect.provideService(CurrentUser, subject), Effect.flip);
          expect(error._tag).toBe("ConversationNotFoundError");
        }
        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { deletedAt: at(2) },
        });
        expect(
          (yield* read.pipe(Effect.provideService(CurrentUser, brunoContext), Effect.flip))._tag,
        ).toBe("ConversationNotFoundError");
        const parentId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(1),
        });
        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { deletedAt: null, parentId },
        });
        expect(
          (yield* read.pipe(Effect.provideService(CurrentUser, brunoContext), Effect.flip))._tag,
        ).toBe("ConversationNotFoundError");
      }).pipe(
        Effect.provide([createAllDbsLayer({ seed: true }), MemorySchedulingNoop]),
        Effect.provideService(AnalyticsService, {
          forSubject: () => ({ capture: () => Effect.void }),
        } as never),
      ),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { brunoContext, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import {
  minute,
  seedCardConversation,
  seedChatMessage,
  seedToolCircle,
  TOOL_CIRCLE,
} from "./circleChatToolFixtures";
import { ReadConversationLive } from "./readConversationLive";

const TEST_TIMEOUT = { timeout: 60_000 };

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const chatLink = (messageId: string) => `${appUrl}/circles/${TOOL_CIRCLE.slug}#chat-${messageId}`;

type ReadOptions = Omit<Parameters<typeof ReadConversationLive>[0], "position"> & {
  readonly position?: Parameters<typeof ReadConversationLive>[0]["position"];
};

const read = ({ position = { kind: "latest" }, ...parameters }: ReadOptions) =>
  ReadConversationLive({ ...parameters, position }).pipe(
    Effect.provideService(CurrentUser, brunoContext),
  );

const seedBusyConversation = Effect.gen(function* () {
  yield* seedToolCircle;
  yield* seedCardConversation({ id: "busy", title: "Busy thread", lastMessageAt: minute(5) });
  yield* Effect.forEach(Array.range(1, 5), (index) =>
    seedChatMessage({
      id: `m${index}`,
      text: `Message ${index}`,
      at: minute(index),
      postId: "busy",
    }),
  );
});

describe("ReadConversation on a conversation gathered from chat", () => {
  it.effect(
    "says where it stands and links the agreed message and open questions into the chat",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedToolCircle;
        yield* seedCardConversation({
          id: "pricing",
          title: "Pricing page",
          lastMessageAt: minute(3),
          phase: "waiting",
          whereStands: "The annual discount is still open",
          waitingWhy: "Fabia owns the discount call",
          agreedStatement: "Launch the page on Friday",
          openQuestions: [
            { messageId: "question", askedBy: BRUNO_MEMBER_ID, addressedTo: [FABIA_MEMBER_ID] },
          ],
          members: [{ memberId: BRUNO_MEMBER_ID }, { memberId: FABIA_MEMBER_ID, waitingOn: true }],
        });
        yield* seedChatMessage({
          id: "question",
          text: "Can we do 20% off annual?",
          at: minute(1),
          postId: "pricing",
        });
        yield* seedChatMessage({
          id: "agreed",
          text: "Friday it is",
          at: minute(2),
          authorId: FABIA_MEMBER_ID,
          postId: "pricing",
        });
        yield* db.conversationCard.update({
          where: { id: "pricing" },
          data: { agreedMessageId: "agreed" },
        });

        const conversation = yield* read({ conversationId: "pricing" });

        expect(conversation.title).toBe("Pricing page");
        expect(conversation.fromChat).toBe(true);
        expect(conversation.content).toContain("gathered this conversation from the circle chat");
        expect(conversation.content).toContain("The annual discount is still open");
        expect(conversation.card).toMatchObject({
          phase: "waiting",
          status: "waiting",
          whereStands: "The annual discount is still open",
          waitingOn: [{ memberId: FABIA_MEMBER_ID, name: expect.stringContaining("Fabia") }],
          waitingWhy: "Fabia owns the discount call",
          agreed: {
            statement: "Launch the page on Friday",
            messageId: "agreed",
            url: chatLink("agreed"),
          },
          openQuestions: [
            {
              messageId: "question",
              askedBy: expect.stringContaining("Bruno"),
              addressedTo: [expect.stringContaining("Fabia")],
              excerpt: "Can we do 20% off annual?",
              url: chatLink("question"),
            },
          ],
          lastMessageAt: minute(3),
        });
        expect(Array.map(conversation.card?.members ?? [], ({ memberId }) => memberId)).toEqual([
          FABIA_MEMBER_ID,
          BRUNO_MEMBER_ID,
        ]);
        expect(conversation.messages).toEqual([
          expect.objectContaining({ id: "question", url: chatLink("question") }),
          expect.objectContaining({ id: "agreed", url: chatLink("agreed") }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads a busy conversation from its end and pages back without gaps",
    () =>
      Effect.gen(function* () {
        yield* seedBusyConversation;

        const newest = yield* read({
          conversationId: "busy",
          position: { kind: "latest" },
          limit: 2,
        });
        if (newest.previous === null) throw new Error("Expected an older message position");

        const middle = yield* read({
          conversationId: "busy",
          position: newest.previous,
          limit: 2,
        });
        if (middle.previous === null) throw new Error("Expected another older message position");

        const oldest = yield* read({
          conversationId: "busy",
          position: middle.previous,
          limit: 2,
        });
        const replyIds = (page: typeof newest) => Array.map(page.messages ?? [], ({ id }) => id);

        expect(replyIds(newest)).toEqual(["m4", "m5"]);
        expect(newest).toMatchObject({ previous: { kind: "before", messageId: "m4" } });
        expect(replyIds(middle)).toEqual(["m2", "m3"]);
        expect(middle).toMatchObject({ previous: { kind: "before", messageId: "m2" } });
        expect(replyIds(oldest)).toEqual(["m1"]);
        expect(oldest.previous).toBeNull();
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves out a message still uploading, from the page and as a cursor",
    () =>
      Effect.gen(function* () {
        yield* seedBusyConversation;
        yield* seedChatMessage({
          id: "staged",
          text: "Here's the deck",
          at: minute(6),
          postId: "busy",
          uploadStaged: true,
        });

        const latest = yield* read({ conversationId: "busy", limit: 3 });
        const exit = yield* read({
          conversationId: "busy",
          position: { kind: "around", messageId: "staged" },
        }).pipe(Effect.exit);

        expect(Array.map(latest.messages ?? [], ({ id }) => id)).toEqual(["m3", "m4", "m5"]);
        expect(exit).toMatchObject({
          _tag: "Failure",
          cause: {
            _tag: "Fail",
            error: { _tag: "InvalidConversationMessageCursorError", cursor: "staged" },
          },
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "rejects a before cursor from another conversation",
    () =>
      Effect.gen(function* () {
        yield* seedBusyConversation;
        yield* seedChatMessage({ id: "elsewhere", text: "Unfiled", at: minute(9) });

        const exit = yield* read({
          conversationId: "busy",
          position: { kind: "before", messageId: "elsewhere" },
        }).pipe(Effect.exit);

        expect(exit).toMatchObject({
          _tag: "Failure",
          cause: {
            _tag: "Fail",
            error: { _tag: "InvalidConversationMessageCursorError", cursor: "elsewhere" },
          },
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "points a merged conversation at the one it was merged into",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedToolCircle;
        yield* seedCardConversation({ id: "main", title: "Main thread", lastMessageAt: minute(2) });
        yield* seedCardConversation({ id: "dupe", title: "Duplicate", lastMessageAt: minute(1) });
        yield* db.teamMessageBoardPost.update({
          where: { id: "dupe" },
          data: { mergedIntoPostId: "main" },
        });

        const exit = yield* read({ conversationId: "dupe" }).pipe(Effect.exit);

        expect(exit).toMatchObject({
          _tag: "Failure",
          cause: {
            _tag: "Fail",
            error: {
              _tag: "ConversationMergedError",
              conversationId: "dupe",
              mergedIntoId: "main",
              mergedIntoTitle: "Main thread",
              url: `${appUrl}/circles/${TOOL_CIRCLE.slug}/conversation/main`,
            },
          },
        });
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "carries the chat message a reply answers inline",
    () =>
      Effect.gen(function* () {
        yield* seedToolCircle;
        yield* seedCardConversation({ id: "thread", title: "Thread", lastMessageAt: minute(2) });
        yield* seedChatMessage({
          id: "asked",
          text: "Who can review the pricing copy?",
          at: minute(1),
          authorId: FABIA_MEMBER_ID,
        });
        yield* seedChatMessage({
          id: "answer",
          text: "I can",
          at: minute(2),
          postId: "thread",
          replyToMessageId: "asked",
        });

        const conversation = yield* read({ conversationId: "thread" });

        expect(conversation.messages).toEqual([
          expect.objectContaining({
            id: "answer",
            url: chatLink("answer"),
            replyTo: {
              messageId: "asked",
              authorName: expect.stringContaining("Fabia"),
              excerpt: "Who can review the pricing copy?",
            },
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "hides an internal reply target from a connected circle's agent",
    () =>
      Effect.gen(function* () {
        yield* seedToolCircle;
        yield* seedCardConversation({ id: "thread", title: "Thread", lastMessageAt: minute(2) });
        yield* seedChatMessage({
          id: "aside",
          text: "Our margin is 22%",
          at: minute(1),
          internal: true,
        });
        yield* seedChatMessage({
          id: "answer",
          text: "Noted",
          at: minute(2),
          postId: "thread",
          replyToMessageId: "aside",
        });

        const conversation = yield* read({ conversationId: "thread" }).pipe(
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              circleId: TOOL_CIRCLE.id,
              allowedCircleIds: [TOOL_CIRCLE.id],
              sourcePostId: "thread",
              sourceReplyId: Option.none(),
            }),
          ),
          Effect.provideService(AgentConversationContext, {
            memory: { connectedCircle: true },
          } as never),
        );

        expect(conversation.messages).toEqual([expect.objectContaining({ id: "answer" })]);
        expect(conversation.messages?.[0]).not.toHaveProperty("replyTo");
      }).pipe(Effect.provide(testLayer)),
    TEST_TIMEOUT,
  );
});

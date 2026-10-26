import type { ActivitySignal } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { memberSignalsOf } from "@reintersect/effect/schema";
import { AnalyticsTestLayer, S3TestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { BRUNO_CTX, FABIA_CTX } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { recordActivityMemberSignals } from "#activity/recordSignals";
import {
  ChatNotificationsTestLayer,
  fileIntoNewConversation,
  mentionDocument,
  sendChat,
} from "#notifications/circleChat/testFixtures";
import { newCirclePostSignals, postActivitySignals } from "./conversationKinds";
import { commentMentionSignals, inlineReplySignals } from "./messageKinds";

const TestLayer = Layer.mergeAll(
  ChatNotificationsTestLayer,
  AnalyticsTestLayer,
  S3TestLayer,
  WebPushTestLayer,
);

const TEXT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "On it" }] }],
};

const eventOf = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostEvent.findUniqueOrThrow({
      where: { replyId: messageId },
      select: { id: true, rootPostId: true },
    }),
  );

const record = (signals: ReadonlyArray<ActivitySignal>) =>
  recordActivityMemberSignals(
    Array.flatMap(signals, (signal) =>
      Array.map(memberSignalsOf(signal), (member) => ({
        signal: member,
        context: signal.context,
        deleteKeys: [],
      })),
    ),
  );

const mentionedConversation = Effect.gen(function* () {
  const mentionId = yield* sendChat({
    ctx: FABIA_CTX,
    content: mentionDocument(BRUNO_MEMBER_ID, " can you check the pricing copy?"),
  });
  const postId = yield* fileIntoNewConversation([mentionId]);
  const replyId = yield* sendChat({ ctx: BRUNO_CTX, content: TEXT, postId });

  return { mentionId, postId, replyId };
});

describe("conversation signal builders", () => {
  it.effect(
    "keeps an inline reply's request when the reply's post activity landed first",
    () =>
      Effect.gen(function* () {
        const { postId, replyId } = yield* mentionedConversation;
        const reply = yield* eventOf(replyId);

        yield* record(
          yield* postActivitySignals({
            payload: { eventId: reply.id, postId, replyId },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          }),
        );
        const [recorded] = yield* record(
          yield* inlineReplySignals({
            payload: { messageId: replyId, recipientMemberId: FABIA_MEMBER_ID },
            context: {},
            memberIds: [FABIA_MEMBER_ID],
          }),
        );

        expect(recorded).toMatchObject({ outcome: "applied", request: "open" });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "positions a comment mention on its post event and settles it when the member already replied",
    () =>
      Effect.gen(function* () {
        const { mentionId, postId, replyId } = yield* mentionedConversation;
        const mention = yield* eventOf(mentionId);
        const reply = yield* eventOf(replyId);

        const signals = yield* commentMentionSignals({
          payload: { commentId: mentionId },
          context: {},
          memberIds: [BRUNO_MEMBER_ID],
        });
        const [recorded] = yield* record(signals);

        expect(signals).toMatchObject([
          {
            kind: "person-mentioned-in-comment",
            occurrenceKey: `mention:${mentionId}`,
            subject: { kind: "conversation", id: postId },
            position: { streamKind: "conversation", streamId: postId, key: mention.id },
            actorId: FABIA_MEMBER_ID,
            audience: [
              {
                memberId: BRUNO_MEMBER_ID,
                repliedThroughKey: reply.id,
                request: { identity: `mention:${mentionId}`, mode: "conversational" },
              },
            ],
          },
        ]);
        expect(recorded).toMatchObject({ outcome: "applied", request: "settledOnArrival" });
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keys post activity by its post event and admits it read once the subscriber read past it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* mentionedConversation;
        const laterId = yield* sendChat({ ctx: FABIA_CTX, content: TEXT, postId });
        const later = yield* eventOf(laterId);
        const build = postActivitySignals({
          payload: { eventId: later.id, postId, replyId: laterId },
          context: {},
          memberIds: [BRUNO_MEMBER_ID],
        });

        const unread = yield* build;

        yield* db.teamMessageBoardPostSubscriber.updateMany({
          where: { postId, teamMember: { memberId: BRUNO_MEMBER_ID } },
          data: { lastSeenActivityId: later.id },
        });

        const read = yield* build;

        expect(unread).toMatchObject([
          {
            kind: "new-post-activity",
            occurrenceKey: later.id,
            position: { streamKind: "conversation", streamId: postId, key: later.id },
            actorId: FABIA_MEMBER_ID,
            audience: [
              { memberId: BRUNO_MEMBER_ID, reason: "inConversation", readThroughKey: null },
            ],
          },
        ]);
        expect(read[0]?.audience).toMatchObject([{ readThroughKey: later.id }]);
        expect((yield* record(read))[0]?.outcome).toBe("alreadyRead");
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "credits a conversation the machine filed to the person whose message opened it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId } = yield* mentionedConversation;
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: postId },
          select: { author: { select: { kind: true } } },
        });
        const signals = yield* newCirclePostSignals({
          payload: { postId },
          context: {},
          memberIds: [BRUNO_MEMBER_ID],
        });

        expect(post.author.kind).toBe("agent");
        expect(signals).toMatchObject([{ kind: "new-circle-post", actorId: FABIA_MEMBER_ID }]);
      }).pipe(Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});

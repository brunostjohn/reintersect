import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Order } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import {
  circleChatClientMutators,
  commentReactionClientMutators,
  postClientMutators,
} from "#mutations/index";

const sendMessage = Effect.fn("test.sendMessage")(function* (text: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* () {
  const messageId = yield* sendMessage("Shall we ship on Friday?");
  const postId = createId();

  yield* runMutator(circleChatClientMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return { messageId, postId };
});

describe("[zero.client] circleChat.removeStatus", () => {
  it.effect(
    "records a server-only correction per conversation and adds nothing to status history",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const first = yield* startConversation();
        const second = yield* startConversation();
        const status = yield* db.circleStatus.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            phase: "discussing",
            label: "Scoping",
            state: "active",
          },
        });
        const postIds = [first.postId, second.postId];

        yield* db.conversationCard.updateMany({
          where: { id: { in: postIds } },
          data: { circleStatusId: status.id },
        });

        const statusChangesBefore = yield* db.conversationStatusChange.count({
          where: { postId: { in: postIds } },
        });

        yield* runMutator(circleChatClientMutators.removeStatus, {
          args: { teamId: ALL_HANDS_TEAM_ID, statusId: status.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCard.findMany({
            where: { id: { in: postIds } },
            select: { circleStatusId: true, phase: true },
          }),
        ).toEqual([
          { circleStatusId: null, phase: "discussing" },
          { circleStatusId: null, phase: "discussing" },
        ]);
        expect(
          yield* db.conversationStatusChange.count({ where: { postId: { in: postIds } } }),
        ).toBe(statusChangesBefore);
        expect(
          yield* db.conversationCorrection.findMany({
            where: { kind: "remove_status", fromStatusId: status.id },
            orderBy: { fromPostId: "asc" },
          }),
        ).toEqual(
          Array.map(Array.sort(postIds, Order.string), (postId) =>
            expect.objectContaining({
              actorId: BRUNO_MEMBER_ID,
              fromPostId: postId,
              toPostId: postId,
              fromPhase: "discussing",
              toPhase: "discussing",
              toStatusId: null,
              fromStatusLabel: "Scoping",
              cardRevision: expect.any(Number),
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.dismissProactive feedback events", () => {
  it.effect(
    "appends every verdict and keeps them after the note is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage("This one has been waiting a while");
        const proactive = yield* db.proactiveMessage.create({
          data: { teamId: ALL_HANDS_TEAM_ID, messageId, kind: "stuck" },
        });

        yield* runMutator(circleChatClientMutators.dismissProactive, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            proactiveId: proactive.id,
            feedback: "helpful",
            dismiss: false,
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.dismissProactive, {
          args: { teamId: ALL_HANDS_TEAM_ID, proactiveId: proactive.id, feedback: "unhelpful" },
          ctx: BRUNO_CTX,
        });
        yield* db.proactiveMessage.delete({ where: { id: proactive.id } });

        expect(
          yield* db.proactiveFeedbackEvent.findMany({
            where: { proactiveId: proactive.id },
            orderBy: { createdAt: "asc" },
          }),
        ).toEqual([
          expect.objectContaining({
            proactiveMessageId: null,
            messageId,
            kind: "stuck",
            memberId: BRUNO_MEMBER_ID,
            feedback: "helpful",
            dismissed: false,
          }),
          expect.objectContaining({
            proactiveMessageId: null,
            feedback: "unhelpful",
            dismissed: true,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.dismissAgreed correction", () => {
  it.effect(
    "keeps the statement, the phase and the evidence a person dismissed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { messageId, postId } = yield* startConversation();
        const correctionId = createId();

        yield* db.conversationCard.update({
          where: { id: postId },
          data: {
            phase: "agreed",
            agreedStatement: "Ship on Friday",
            agreedMessageId: messageId,
            agreedEvidenceMessageIds: [messageId],
            agreedAt: new Date(),
          },
        });
        yield* runMutator(circleChatClientMutators.dismissAgreed, {
          args: { teamId: ALL_HANDS_TEAM_ID, postId, dismissedAt: Date.now(), correctionId },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({
          kind: "dismiss_agreed",
          fromPhase: "agreed",
          agreedStatement: "Ship on Friday",
          messageIds: [messageId],
          fromPostId: postId,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] post.edit on a chat conversation", () => {
  it.effect(
    "records the new title as a rename correction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { postId } = yield* startConversation();
        const before = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        yield* runMutator(postClientMutators.edit, {
          args: {
            id: postId,
            title: textDocument("Friday launch"),
            content: textDocument("Shall we ship on Friday?"),
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCorrection.findMany({
            where: { teamId: ALL_HANDS_TEAM_ID, kind: "rename" },
          }),
        ).toEqual([
          expect.objectContaining({
            fromPostId: postId,
            toPostId: postId,
            fromTitle: before.titleText,
            toTitle: "Friday launch",
            cardRevision: before.revision,
            actorId: BRUNO_MEMBER_ID,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] commentReaction removal events", () => {
  it.effect(
    "appends who reacted, who removed it and when, and still deletes the reaction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = yield* sendMessage("Ship it on Friday?");
        const reactedAt = Date.now();

        yield* runMutator(commentReactionClientMutators.create, {
          args: { emoji: "👍", commentId, id: createId(), createdAt: reactedAt },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(commentReactionClientMutators.delete, {
          args: { emoji: "👍", commentId },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostCommentReaction.findMany({ where: { commentId } }),
        ).toEqual([]);
        expect(yield* db.commentReactionRemoval.findMany({ where: { commentId } })).toEqual([
          expect.objectContaining({
            teamId: ALL_HANDS_TEAM_ID,
            emoji: "👍",
            reactorMemberId: BRUNO_MEMBER_ID,
            reactorActorId: null,
            removedByMemberId: BRUNO_MEMBER_ID,
            source: "person",
            reactedAt: new Date(reactedAt),
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

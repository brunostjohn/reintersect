import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Ref } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import {
  CircleChatServerLog,
  type CorrectionLogEntry,
  circleChatClientMutators,
  commentClientMutators,
  type PlacementLogEntry,
  postClientMutators,
} from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* () {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const sendMessage = Effect.fn("test.sendMessage")(function* (postId?: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

describe("[zero.client] circleChat.startConversation", () => {
  it.effect(
    "starts a conversation from an unfiled message and pins the message to it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = yield* sendMessage();
        const postId = createId();

        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
          ctx: BRUNO_CTX,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: postId },
        });
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
        });
        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: messageId },
        });

        expect(post).toMatchObject({
          fromChat: true,
          authorId: BRUNO_MEMBER_ID,
          legacyCommentCount: 0,
          legacyEventCount: 0,
          promotedAt: null,
        });
        expect(counts).toMatchObject({ commentCount: 1, eventCount: 1 });
        expect(post.createdAt.getTime()).toBe(message.createdAt.getTime());
        expect(message).toMatchObject({ postId, filing: "corrected" });
        expect(event.rootPostId).toBe(postId);
        expect(
          yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } }),
        ).toMatchObject({ titleSource: "machine" });
        expect(yield* db.teamMessageBoardEvent.findUnique({ where: { postId } })).toBeNull();
        expect(yield* db.circleStreamEntry.findUnique({ where: { postId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "moves an already-filed message and its thread into a new conversation with one correction",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const existing = yield* createConversation();
        const messageId = yield* sendMessage(existing);
        const threadReplyId = createId();
        const repliedAt = Date.now();
        const postId = createId();
        const correctionId = createId();

        yield* runMutator(commentClientMutators.create, {
          args: {
            id: threadReplyId,
            postId: existing,
            repliesToId: messageId,
            content: textDocument("Friday works for me"),
            createdAt: repliedAt,
            eventId: createUlid(repliedAt),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.startConversation, {
          args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: messageId } }),
        ).toMatchObject({ postId, filing: "corrected" });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: threadReplyId } }),
        ).toMatchObject({ postId, repliesToId: messageId });
        expect(
          yield* db.conversationCorrection.findMany({ where: { teamId: ALL_HANDS_TEAM_ID } }),
        ).toEqual([
          expect.objectContaining({
            id: correctionId,
            kind: "start_conversation",
            messageIds: [messageId],
            fromPostId: existing,
            toPostId: postId,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "logs the correction before its placement on the server",
    Effect.fn(
      function* () {
        const messageId = yield* sendMessage();
        const postId = createId();
        const correctionId = createId();
        const corrections = yield* Ref.make<
          ReadonlyArray<{ readonly entry: CorrectionLogEntry; readonly placementsBefore: number }>
        >([]);
        const placements = yield* Ref.make<ReadonlyArray<PlacementLogEntry>>([]);

        yield* runTransaction(
          circleChatClientMutators.startConversation
            .effect({
              args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId },
              ctx: BRUNO_CTX,
            })
            .pipe(
              Effect.provideService(
                CircleChatServerLog,
                CircleChatServerLog.of({
                  placements: (entries) => Ref.update(placements, (rows) => [...rows, ...entries]),
                  correction: (entry) =>
                    Ref.get(placements).pipe(
                      Effect.andThen((logged) =>
                        Ref.update(corrections, (rows) => [
                          ...rows,
                          { entry, placementsBefore: logged.length },
                        ]),
                      ),
                    ),
                  tombstones: () => Effect.void,
                  circleTombstones: () => Effect.void,
                  reactionRemovals: () => Effect.void,
                  proactiveFeedback: () => Effect.void,
                }),
              ),
            ),
        );

        expect(yield* Ref.get(corrections)).toEqual([
          {
            entry: expect.objectContaining({
              id: correctionId,
              kind: "start_conversation",
              actorId: BRUNO_MEMBER_ID,
              messageIds: [messageId],
              fromPostId: null,
              toPostId: postId,
            }),
            placementsBefore: 0,
          },
        ]);
        expect(yield* Ref.get(placements)).toEqual([
          expect.objectContaining({
            messageId,
            chosen: postId,
            filing: "corrected",
            outcome: "applied",
            source: "person",
            correctionId,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

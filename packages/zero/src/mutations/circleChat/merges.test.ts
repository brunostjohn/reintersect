import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, rowCtid, runMutator, runTransaction } from "#__test__/index";
import { retireMergedConversation } from "#mutations/circleChat/merges";
import { circleChatClientMutators, postClientMutators } from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const sendMessage = Effect.fn("test.sendMessage")(function* (postId: string) {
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
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const mergeSetup = Effect.fn("test.mergeSetup")(function* () {
  const source = yield* createConversation("Launch plan");
  const target = yield* createConversation("Pricing");
  const messageIds = [yield* sendMessage(source), yield* sendMessage(source)];
  const mergeCorrectionId = createId();

  yield* runMutator(circleChatClientMutators.setStatus, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      postId: source,
      phase: "done",
      changeId: createId(),
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  yield* runMutator(circleChatClientMutators.mergeConversations, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      sourcePostId: source,
      targetPostId: target,
      correctionId: mergeCorrectionId,
    },
    ctx: BRUNO_CTX,
  });

  return { source, target, messageIds, mergeCorrectionId };
});

describe("[zero.client] circleChat.unmergeConversation", () => {
  it.effect(
    "restores the merged-away conversation and moves its messages back",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const before = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const { source, target, messageIds, mergeCorrectionId } = yield* mergeSetup();
        const correctionId = createId();

        expect(
          yield* db.conversationCard.findUniqueOrThrow({ where: { id: source } }),
        ).toMatchObject({ phase: "done", phaseSource: "person" });
        expect(yield* db.conversationStatusChange.count({ where: { postId: source } })).toBe(1);
        expect(yield* db.circleStreamEntry.findUnique({ where: { postId: source } })).toBeNull();

        yield* runMutator(circleChatClientMutators.unmergeConversation, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId: source,
            mergeCorrectionId,
            messageIds,
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: source } });
        const counts = yield* db.teamMessageBoardPostCounts.findUniqueOrThrow({
          where: { id: source },
        });
        const team = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );
        const messages = yield* db.teamMessageBoardPostComment.findMany({
          where: { id: { in: messageIds } },
        });

        expect(post.mergedIntoPostId).toBeNull();
        expect(counts.commentCount).toBe(2);
        expect(messages).toEqual([
          expect.objectContaining({ postId: source, filing: "corrected" }),
          expect.objectContaining({ postId: source, filing: "corrected" }),
        ]);
        expect(
          yield* db.conversationCard.findUniqueOrThrow({ where: { id: source } }),
        ).toMatchObject({ titleText: "Launch plan", phase: "done", phaseSource: "person" });
        expect(yield* db.conversationStatusChange.count({ where: { postId: source } })).toBe(1);
        expect(yield* db.teamMessageBoardEvent.findUnique({ where: { postId: source } })).not.toBe(
          null,
        );
        expect(yield* db.circleStreamEntry.findUnique({ where: { postId: source } })).not.toBe(
          null,
        );
        expect(team.postCount).toBe(before.postCount + 2);
        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({
          kind: "unmerge",
          messageIds,
          fromPostId: target,
          toPostId: source,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses once a merged message has moved on",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { source, messageIds, mergeCorrectionId } = yield* mergeSetup();
        const elsewhere = yield* createConversation("Hiring");
        const [moved = ""] = messageIds;

        yield* runMutator(circleChatClientMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [moved],
            toPostId: elsewhere,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        });

        const result = yield* runMutator(circleChatClientMutators.unmergeConversation, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId: source,
            mergeCorrectionId,
            messageIds,
            correctionId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: source } }),
        ).toMatchObject({ mergedIntoPostId: expect.any(String) });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes and tombstones the cards merged into a conversation when it is deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { source, target } = yield* mergeSetup();

        yield* runMutator(postClientMutators.delete, {
          args: { postId: target, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.conversationCard.findUnique({ where: { id: source } })).toBeNull();

        const tombstoned = yield* db.structuringTombstone.findMany({
          where: { kind: "conversation" },
          select: { entityId: true },
        });

        expect(tombstoned).toHaveLength(2);
        expect(tombstoned).toEqual(
          expect.arrayContaining([{ entityId: source }, { entityId: target }]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes chat conversations and the cards merged into them as labels, with no tombstones",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { source, target } = yield* mergeSetup();

        yield* db.teamMessageBoardPost.updateMany({
          where: { id: { in: [source, target] } },
          data: { fromChat: true },
        });
        yield* runMutator(postClientMutators.delete, {
          args: { postId: target, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.conversationCard.findUnique({ where: { id: source } })).toBeNull();
        expect(
          yield* db.structuringTombstone.findMany({ where: { kind: "conversation" } }),
        ).toEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] circleChat.retireMergedConversation", () => {
  it.effect(
    "leaves the circle head untouched when the circle never counted the conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const createdAt = Date.now();

        const target = yield* createConversation("Pricing");
        const chatOnly = yield* db.teamMessageBoardPost.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_CTX.memberId,
            title: textDocument("Side thread"),
            content: textDocument(""),
            fromChat: true,
            createdAt: new Date(createdAt),
          },
        });
        const before = yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID);

        yield* runTransaction(
          retireMergedConversation({
            post: {
              id: chatOnly.id,
              teamId: ALL_HANDS_TEAM_ID,
              title: chatOnly.title,
              aiGeneratedTitle: null,
              appStreamId: null,
              fromChat: true,
              promotedAt: null,
              createdAt,
            },
            targetPostId: target,
            now: createdAt,
          }),
        );

        expect(yield* rowCtid("TeamHead", ALL_HANDS_TEAM_ID)).toBe(before);
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: chatOnly.id } }),
        ).toMatchObject({ mergedIntoPostId: target });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

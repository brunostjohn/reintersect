import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { PosthogTest, RecentActivityTest } from "@reintersect/effect/test";
import { Effect, Equal, Exit } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { aiServerMutators } from "#mutations/server/ai/index";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";
import { decisionServerMutators } from "#mutations/server/decision";
import { postServerMutators } from "#mutations/server/post";
import { postReactionServerMutators } from "#mutations/server/postReaction";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const validTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test Post" }] }],
};

const TEST_POST_ID = "test-post-a1b2c3d4";

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const disconnectAllHandsPeer = Effect.fn("test.disconnectAllHandsPeer")(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "peer",
            status: "disconnected",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "Acme",
          },
        ],
      },
    },
  });
});

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
    },
  });

  return post.id;
});

const seedComment = Effect.fn("test.seedComment")(function* () {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return comment.id;
});

const expectNothingDeferred = Effect.fn("test.expectNothingDeferred")(function* () {
  const bgJobs = yield* BackgroundJobsTest;
  const posthog = yield* PosthogTest;
  const recentActivity = yield* RecentActivityTest;

  expect(yield* bgJobs.getScheduledJobs).toEqual([]);
  expect(yield* posthog.getCapturedEvents).toEqual([]);
  expect(yield* recentActivity.getRecorded).toEqual([]);
});

describe("[zero.server] writes in a disconnected peer circle", () => {
  it.effect(
    "refuses post.create, post.edit and post.delete without deferring side effects",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost();

        yield* disconnectAllHandsPeer();

        const now = Date.now();
        const created = yield* runMutator(postServerMutators.create, {
          args: {
            id: TEST_POST_ID,
            title: validTitleContent,
            content: validParagraphContent,
            teamSlug: "all-hands",
            createdAt: now,
            eventId: createUlid(now),
          },
          ctx,
        }).pipe(Effect.exit);
        const edited = yield* runMutator(postServerMutators.edit, {
          args: { id: postId, title: validTitleContent, content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(postServerMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx,
        }).pipe(Effect.exit);

        expect(Equal.equals(created, READ_ONLY)).toBe(true);
        expect(Equal.equals(edited, READ_ONLY)).toBe(true);
        expect(Equal.equals(deleted, READ_ONLY)).toBe(true);

        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } }),
        ).toBeNull();
        expect(
          (yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } })).editedAt,
        ).toBeNull();

        yield* expectNothingDeferred();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses comment.create, comment.edit and comment.delete without deferring side effects",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const commentId = yield* seedComment();

        yield* disconnectAllHandsPeer();

        const now = Date.now();
        const replyId = createId();
        const created = yield* runMutator(commentServerMutators.create, {
          args: {
            id: replyId,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            content: validParagraphContent,
            createdAt: now,
            eventId: createUlid(now),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx,
        }).pipe(Effect.exit);
        const edited = yield* runMutator(commentServerMutators.edit, {
          args: { id: commentId, content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(commentServerMutators.delete, {
          args: { id: commentId },
          ctx,
        }).pipe(Effect.exit);

        expect(Equal.equals(created, READ_ONLY)).toBe(true);
        expect(Equal.equals(edited, READ_ONLY)).toBe(true);
        expect(Equal.equals(deleted, READ_ONLY)).toBe(true);

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: replyId } }),
        ).toBeNull();
        expect(
          (yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: commentId } }))
            .editedAt,
        ).toBeNull();

        yield* expectNothingDeferred();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "refuses decisions, agent runs and reactions without deferring side effects",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const commentId = yield* seedComment();
        const decisionRunId = createId();
        const conversationId = createId();
        const postReactionId = createId();
        const commentReactionId = createId();

        yield* disconnectAllHandsPeer();

        const now = Date.now();
        const results = yield* Effect.all({
          decide: runMutator(decisionServerMutators.decide, {
            args: {
              postId: DECISION_DEMO_POST_ID,
              decisionRunId,
              resultDecisionId: createId(),
              anchorReplyId: null,
              resolutionNote: null,
            },
            ctx,
          }).pipe(Effect.exit),
          remove: runMutator(decisionServerMutators.remove, {
            args: {
              postId: DECISION_DEMO_POST_ID,
              expectedDecisionId: null,
              expectedDecisionRunId: null,
            },
            ctx,
          }).pipe(Effect.exit),
          execute: runMutator(aiServerMutators.executePost, {
            args: {
              postId: DECISION_DEMO_POST_ID,
              conversationId,
              participantId: createId(),
              shareId: createId(),
              systemEventId: createId(),
              eventId: createUlid(now),
              assistantMessageId: createId(),
              assistantEventId: createUlid(now + 1),
              streamId: createId(),
              startedAt: now,
              modelProvider: "OpenAICodex",
              modelId: "gpt-5.5",
            },
            ctx,
          }).pipe(Effect.exit),
          postReaction: runMutator(postReactionServerMutators.create, {
            args: {
              id: postReactionId,
              postId: DECISION_DEMO_POST_ID,
              emoji: "👍",
              createdAt: now,
            },
            ctx,
          }).pipe(Effect.exit),
          commentReaction: runMutator(commentReactionServerMutators.create, {
            args: { id: commentReactionId, commentId, emoji: "👍", createdAt: now },
            ctx,
          }).pipe(Effect.exit),
        });

        expect(Equal.equals(results.decide, READ_ONLY)).toBe(true);
        expect(Equal.equals(results.remove, READ_ONLY)).toBe(true);
        expect(Equal.equals(results.execute, READ_ONLY)).toBe(true);
        expect(Equal.equals(results.postReaction, READ_ONLY)).toBe(true);
        expect(Equal.equals(results.commentReaction, READ_ONLY)).toBe(true);

        expect(
          yield* db.teamMessageBoardPostDecisionRun.findUnique({ where: { id: decisionRunId } }),
        ).toBeNull();
        expect(
          yield* db.memberAgentConversation.findUnique({ where: { id: conversationId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostReaction.findUnique({ where: { id: postReactionId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostCommentReaction.findUnique({
            where: { id: commentReactionId },
          }),
        ).toBeNull();

        yield* expectNothingDeferred();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

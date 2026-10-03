import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { PosthogTest, RecentActivityTest } from "@reintersect/effect/test";
import {
  documentNode,
  makeAgentBlockNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import {
  createContentWithPersonMention,
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  expectParseError,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  runZQL,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const EVENT_TEST_TIME = Date.now();

const questionContent = {
  type: "doc" as const,
  content: [
    { type: "paragraph", content: [{ type: "text", text: "How long is the digest window?" }] },
  ],
};

describe("[zero.server] comment.create", () => {
  it.effect(
    "records replies and sub-replies in the author's recent activity",
    Effect.fn(
      function* () {
        const recentActivity = yield* RecentActivityTest;
        const replyId = createId();
        const subReplyId = createId();
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: replyId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx,
        });
        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME + 1,
            eventId: createUlid(EVENT_TEST_TIME + 1),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: subReplyId,
            postId: testPostId(0),
            repliesToId: replyId,
            content: validParagraphContent,
          },
          ctx,
        });

        expect(yield* recentActivity.getRecorded).toMatchObject([
          {
            memberId: BRUNO_MEMBER_ID,
            entry: { kind: "replyCreated", replyId, postId: testPostId(0) },
          },
          {
            memberId: BRUNO_MEMBER_ID,
            entry: {
              kind: "replyCreated",
              replyId: subReplyId,
              postId: testPostId(0),
              parentReplyId: replyId,
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: "not-a-valid-cuid",
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Invalid cuid2 ID");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(0),
            content: emptyContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(0),
            content: filePlaceholderContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "orders events after the locked post tail",
    Effect.fn(
      function* () {
        const firstCommentId = createId();
        const secondCommentId = createId();
        const postId = testPostId(0);
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: firstCommentId,
            postId,
            content: validParagraphContent,
          },
          ctx,
        });

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: secondCommentId,
            postId,
            content: validParagraphContent,
          },
          ctx,
        });

        const firstEvent = yield* runZQL(
          builder.teamMessageBoardPostEvent.where("replyId", "=", firstCommentId).one(),
        ).pipe(Effect.andThen(Option.fromNullable));
        const secondEvent = yield* runZQL(
          builder.teamMessageBoardPostEvent.where("replyId", "=", secondCommentId).one(),
        ).pipe(Effect.andThen(Option.fromNullable));

        expect(decodeUlidTime(secondEvent.id)).toBeGreaterThan(decodeUlidTime(firstEvent.id));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "orders activity after the locked circle head",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = testPostId(0);
        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const circleHead = createUlid(EVENT_TEST_TIME + 10_000);
        const rawEventId = createUlid(EVENT_TEST_TIME);
        const commentId = createId();

        yield* db.team.update({
          where: { id: post.teamId },
          data: { latestActivityId: circleHead },
        });

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: rawEventId,
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: commentId,
            postId,
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const event = yield* db.teamMessageBoardPostEvent.findUniqueOrThrow({
          where: { replyId: commentId },
        });
        const activity = yield* db.teamMessageBoardActivity.findUniqueOrThrow({
          where: { id: event.id },
        });

        expect(event.id > circleHead).toBe(true);
        expect(event.id).not.toBe(rawEventId);
        expect(activity.id).toBe(event.id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should schedule the retryable comment notification job with creation-time mentions",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;
        const id = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id,
            postId: testPostId(0),
            content: createContentWithPersonMention(AUSTIN_MEMBER_ID),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const notificationJobs = jobs.filter((job) => job.jobId === "create-comment-notifications");

        expect(notificationJobs).toHaveLength(1);
        expect(notificationJobs[0]?.payload).toEqual({
          actorId: BRUNO_MEMBER_ID,
          commentId: id,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
          repliesToId: undefined,
        });
        expect(notificationJobs[0]?.idempotencyKey).toBe(id);
        expect(notificationJobs[0]?.options).toEqual({
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.create — top commenters scheduling", () => {
  it.effect(
    "should schedule immediate recompute when < 3 top commenters exist",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const recomputeJobs = jobs.filter((j) => j.jobId === "recompute-top-commenters");

        expect(recomputeJobs).toHaveLength(1);
        expect(recomputeJobs[0]?.payload).toEqual({ postId: testPostId(0) });
        // Immediate: idempotency key contains "now", no delay
        expect(recomputeJobs[0]?.idempotencyKey).toContain("now");
        expect(recomputeJobs[0]?.options.delay).toBeUndefined();
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should schedule debounced recompute when 3 top commenters already exist",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const postId = testPostId(1);

        // Insert 3 top commenters for this post
        yield* db.teamMessageBoardPostTopCommenter.createMany({
          data: [
            { id: createId(), postId, memberId: BRUNO_MEMBER_ID, rank: 1 },
            { id: createId(), postId, memberId: FABIA_MEMBER_ID, rank: 2 },
            { id: createId(), postId, memberId: AUSTIN_MEMBER_ID, rank: 3 },
          ],
        });

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId,
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const recomputeJobs = jobs.filter((j) => j.jobId === "recompute-top-commenters");

        expect(recomputeJobs).toHaveLength(1);
        expect(recomputeJobs[0]?.payload).toEqual({ postId });
        expect(recomputeJobs[0]?.idempotencyKey).toBeUndefined();
        expect(recomputeJobs[0]?.options).toMatchObject({
          delay: 60_000,
          deduplication: {
            id: `top-commenters:${postId}`,
            ttl: 54_000,
            extend: true,
            replace: true,
          },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] comment.delete", () => {
  it.effect(
    "should mark uploads as MarkedForDeletion on comment.delete",
    Effect.fn(
      function* () {
        // First create a comment via the create mutator
        const commentId = createId();
        const createResult = yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: commentId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(createResult)).toBe(true);

        // Create a file upload associated with the comment
        const fileUpload = yield* createFileUpload({
          uploadLocation: "Comment",
          locationId: commentId,
        });

        // Delete the comment
        const deleteResult = yield* runMutator(commentServerMutators.delete, {
          args: { id: commentId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(deleteResult)).toBe(true);

        // Verify file is marked for deletion
        const db = yield* PrismaService;
        const updated = yield* db.fileUpload.findUnique({ where: { id: fileUpload.id } });
        expect(updated?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should schedule one search removal job for the deleted reply subtree",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const parentId = createId();
        const childId = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: parentId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });
        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: childId,
            postId: testPostId(0),
            content: validParagraphContent,
            repliesToId: parentId,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const scheduledBeforeDelete = (yield* bgJobs.getScheduledJobs).length;

        yield* runMutator(commentServerMutators.delete, {
          args: { id: parentId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const subtreeJobs = jobs
          .slice(scheduledBeforeDelete)
          .filter((job) => job.jobId === "remove-comment-subtree-artifacts");

        expect(subtreeJobs).toHaveLength(1);
        expect(subtreeJobs[0]?.payload).toEqual({ commentIds: [parentId, childId] });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should schedule memory retraction when the deleted reply was the only source",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const replyId = createId();
        const memoryId = createId();
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: replyId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx,
        });
        yield* db.agentMemory.create({
          data: {
            id: memoryId,
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "workspace",
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            kind: "knowledge",
            text: "The launch retro happens on Fridays.",
            contentHash: `retract-only-source-${memoryId}`,
            provenance: {
              create: {
                sourceKind: "reply",
                sourceKey: `reply:${replyId}`,
                postId: testPostId(0),
                replyId,
                observedAt: new Date(EVENT_TEST_TIME),
              },
            },
          },
        });

        yield* runMutator(commentServerMutators.delete, { args: { id: replyId }, ctx });

        const jobs = yield* bgJobs.getScheduledJobs;
        const retractionJobs = jobs.filter((job) => job.jobId === "retract-memories");

        expect(retractionJobs).toHaveLength(1);
        expect(retractionJobs[0]?.payload).toEqual({
          organizationId: REINTERSECT_ORG_ID,
          memoryIds: [memoryId],
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should not schedule memory retraction when a surviving reply still backs the memory",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const deletedReplyId = createId();
        const survivingReplyId = createId();
        const memoryId = createId();
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: deletedReplyId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx,
        });
        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME + 1,
            eventId: createUlid(EVENT_TEST_TIME + 1),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: survivingReplyId,
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx,
        });
        yield* db.agentMemory.create({
          data: {
            id: memoryId,
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "workspace",
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            kind: "knowledge",
            text: "The launch retro happens on Fridays.",
            contentHash: `retract-shared-source-${memoryId}`,
            provenance: {
              create: [
                {
                  sourceKind: "reply",
                  sourceKey: `reply:${deletedReplyId}`,
                  postId: testPostId(0),
                  replyId: deletedReplyId,
                  observedAt: new Date(EVENT_TEST_TIME),
                },
                {
                  sourceKind: "reply",
                  sourceKey: `reply:${survivingReplyId}`,
                  postId: testPostId(0),
                  replyId: survivingReplyId,
                  observedAt: new Date(EVENT_TEST_TIME),
                },
              ],
            },
          },
        });

        yield* runMutator(commentServerMutators.delete, { args: { id: deletedReplyId }, ctx });

        const jobs = yield* bgJobs.getScheduledJobs;

        expect(jobs.filter((job) => job.jobId === "retract-memories")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] comment.delete — top commenters scheduling", () => {
  it.effect(
    "should schedule immediate recompute when deleted author is in top 3",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const postId = testPostId(2);

        // Create a comment by Bruno
        const commentId = createId();
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId,
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        // Increment commentCount
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { commentCount: { increment: 1 } },
        });

        // Bruno is in the top commenters
        yield* db.teamMessageBoardPostTopCommenter.create({
          data: { id: createId(), postId, memberId: BRUNO_MEMBER_ID, rank: 1 },
        });

        yield* runMutator(commentServerMutators.delete, {
          args: { id: commentId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const recomputeJobs = jobs.filter((j) => j.jobId === "recompute-top-commenters");

        expect(recomputeJobs).toHaveLength(1);
        expect(recomputeJobs[0]?.payload).toEqual({ postId });
        expect(recomputeJobs[0]?.idempotencyKey).toContain("now");
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should schedule debounced recompute when deleted author is not in top 3",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const postId = testPostId(3);

        // Create a comment by Bruno
        const commentId = createId();
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId,
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        // Increment commentCount
        yield* db.teamMessageBoardPost.update({
          where: { id: postId },
          data: { commentCount: { increment: 1 } },
        });

        // Top commenter is Fabia, not Bruno
        yield* db.teamMessageBoardPostTopCommenter.create({
          data: { id: createId(), postId, memberId: FABIA_MEMBER_ID, rank: 1 },
        });

        yield* runMutator(commentServerMutators.delete, {
          args: { id: commentId },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const recomputeJobs = jobs.filter((j) => j.jobId === "recompute-top-commenters");

        expect(recomputeJobs).toHaveLength(1);
        expect(recomputeJobs[0]?.payload).toEqual({ postId });
        expect(recomputeJobs[0]?.idempotencyKey).toBeUndefined();
        expect(recomputeJobs[0]?.options).toMatchObject({
          delay: 60_000,
          deduplication: {
            id: `top-commenters:${postId}`,
            ttl: 54_000,
            extend: true,
            replace: true,
          },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] comment.create — activation milestones", () => {
  it.effect(
    "should schedule the reply activation job on a top-level comment",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(6),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({ userId: BRUNO_USER_ID, milestone: "reply" });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-reply-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should schedule the subreply activation job on a nested reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const parentId = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: parentId,
            postId: testPostId(7),
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(7),
            content: validParagraphContent,
            repliesToId: parentId,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const activationJobs = jobs.filter(
          (job) => job.jobId === "record-user-activation-in-marketing",
        );

        expect(activationJobs).toHaveLength(1);
        expect(activationJobs[0]?.payload).toEqual({
          userId: BRUNO_USER_ID,
          milestone: "subreply",
        });
        expect(activationJobs[0]?.idempotencyKey).toBe(`activation-subreply-${BRUNO_USER_ID}`);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should debounce circle memory extraction for the post a reply belongs to",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const jobs = yield* bgJobs.getScheduledJobs;
        const memoryJobs = jobs.filter((job) => job.jobId === "extract-post-memories");

        expect(memoryJobs).toHaveLength(1);
        expect(memoryJobs[0]?.payload).toEqual({ postId: testPostId(0) });
        expect(memoryJobs[0]?.options).toMatchObject({
          delay: 300_000,
          deduplication: {
            id: `memory-post:${testPostId(0)}`,
            ttl: 295_000,
            extend: true,
            replace: true,
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should bind the tool links of the post a reply belongs to and leave a statement unhinted",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id: createId(),
            postId: testPostId(0),
            content: validParagraphContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const scheduled = yield* bgJobs.getScheduledJobs;
        const binding = scheduled.filter((job) => job.jobId === "bind-post-resources");

        expect(binding).toHaveLength(1);
        expect(binding[0]?.payload).toEqual({ postId: testPostId(0) });
        expect(scheduled.filter((job) => job.jobId === "answer-reply-question")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "should schedule the private hint for a reply that asks a question",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;
        const id = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id,
            postId: testPostId(0),
            content: questionContent,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const hints = (yield* bgJobs.getScheduledJobs).filter(
          (job) => job.jobId === "answer-reply-question",
        );
        const reply = yield* runZQL(
          builder.teamMessageBoardPostComment.where("id", "=", id).one(),
        ).pipe(Effect.andThen(Option.fromNullable));

        expect(hints).toHaveLength(1);
        expect(hints[0]?.payload).toEqual({ replyId: id });
        expect(hints[0]?.idempotencyKey).toBe(`reply-hint-${id}-${reply.createdAt}`);
        expect(hints[0]?.options).toMatchObject({
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

const videoMomentChip = (timeMs: number) => ({
  type: "videoMoment",
  attrs: { assetId: createId(), timeMs, label: "Demo" },
});

const tableCell = (text: string) => ({
  type: "tableCell",
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [textParagraphNode(text)],
});

const tableNode = (...texts: string[]) => ({
  type: "table",
  content: [{ type: "tableRow", content: texts.map(tableCell) }],
});

const TWO_TABLES_CONTENT = documentNode([
  textParagraphNode("The revenue"),
  tableNode("Revenue", "10"),
  textParagraphNode("Then the costs"),
  tableNode("Cost", "4"),
]);

describe("[zero.server] comment.create — analytics", () => {
  it.effect(
    "counts the video moment chips in the reply",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;
        const id = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id,
            postId: testPostId(0),
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Look at " },
                    videoMomentChip(1000),
                    { type: "text", text: " and " },
                    videoMomentChip(5000),
                  ],
                },
              ],
            },
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "message_board_post_comment_created",
        );

        expect(captured).toHaveLength(1);
        expect(captured[0]?.properties).toMatchObject({
          comment_id: id,
          post_id: testPostId(0),
          video_moment_count: 2,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect.each([
    { tables: 0, content: validParagraphContent },
    { tables: 2, content: TWO_TABLES_CONTENT },
  ])(
    "captures table_count $tables when the reply is created",
    ({ tables, content }) =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;
        const id = createId();

        yield* runMutator(commentServerMutators.create, {
          args: {
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            id,
            postId: testPostId(0),
            content,
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        });

        const captured = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "message_board_post_comment_created",
        );

        expect(captured).toHaveLength(1);
        expect(captured[0]?.properties).toMatchObject({ comment_id: id, table_count: tables });
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
    30_000,
  );
});

const memberCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const mentionQuestion = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" how long is the digest window?")]),
]);

interface CreateAgentTestReplyOptions {
  readonly content: JSONContent;
  readonly offsetMs: number;
  readonly repliesToId?: string;
}

const createAgentTestReply = Effect.fn("test.createAgentTestReply")(function* ({
  content,
  offsetMs,
  repliesToId,
}: CreateAgentTestReplyOptions) {
  const id = createId();
  const createdAt = EVENT_TEST_TIME + offsetMs;

  yield* runMutator(commentServerMutators.create, {
    args: {
      id,
      postId: testPostId(0),
      content,
      repliesToId,
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: memberCtx,
  });

  return id;
});

const seedAgentRootReply = Effect.gen(function* () {
  const db = yield* PrismaService;
  const id = createId();
  const writtenAt = new Date(EVENT_TEST_TIME - 1000);

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: testPostId(0),
      authorId: CIRCLE_AGENT_ACTOR_ID,
      triggeredByMemberId: FABIA_MEMBER_ID,
      content: documentNode([textParagraphNode("The digest window is fifteen minutes.")]),
      createdAt: writtenAt,
      updatedAt: writtenAt,
    },
  });

  return id;
});

const assistanceEffects = Effect.gen(function* () {
  const bgJobs = yield* BackgroundJobsTest;
  const posthog = yield* PosthogTest;

  const scheduled = yield* bgJobs.getScheduledJobs;
  const captured = yield* posthog.getCapturedEvents;

  return {
    turns: scheduled.filter((job) => job.jobId === "circle-agent-turn"),
    hints: scheduled.filter((job) => job.jobId === "answer-reply-question"),
    created: captured
      .filter(({ event }) => event === "message_board_post_comment_created")
      .map(({ properties }) => properties),
  };
});

describe("[zero.server] comment.create — circle agent", () => {
  it.effect(
    "schedules an explicit turn under a top-level reply that mentions it, and no hint",
    Effect.fn(
      function* () {
        const id = yield* createAgentTestReply({ content: mentionQuestion, offsetMs: 0 });

        const { turns, hints, created } = yield* assistanceEffects;

        expect(turns).toStrictEqual([
          {
            jobId: "circle-agent-turn",
            payload: {
              postId: testPostId(0),
              sourceReplyId: id,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: id,
            },
            idempotencyKey: `circle-agent-reply-${id}`,
            options: { attempts: 2, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
          },
        ]);
        expect(hints).toEqual([]);
        expect(created).toMatchObject([{ comment_id: id, circle_agent_trigger: "explicit" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "schedules the hint and no turn for a question without a mention",
    Effect.fn(
      function* () {
        const id = yield* createAgentTestReply({ content: questionContent, offsetMs: 0 });

        const { turns, hints, created } = yield* assistanceEffects;

        expect(turns).toEqual([]);
        expect(hints).toMatchObject([{ payload: { replyId: id } }]);
        expect(created).toHaveLength(1);
        expect(created[0]).not.toHaveProperty("circle_agent_trigger");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "schedules an implicit turn for a follow-up in a thread it wrote",
    Effect.fn(
      function* () {
        const rootId = yield* seedAgentRootReply;
        const id = yield* createAgentTestReply({
          content: questionContent,
          offsetMs: 0,
          repliesToId: rootId,
        });

        const { turns, hints, created } = yield* assistanceEffects;

        expect(turns).toMatchObject([
          {
            payload: {
              postId: testPostId(0),
              sourceReplyId: id,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "implicit",
              repliesToId: rootId,
            },
            idempotencyKey: `circle-agent-reply-${id}`,
          },
        ]);
        expect(hints).toEqual([]);
        expect(created).toMatchObject([{ comment_id: id, circle_agent_trigger: "implicit" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "schedules an explicit turn under the thread root for a mention in someone else's thread",
    Effect.fn(
      function* () {
        const rootId = yield* createAgentTestReply({ content: validParagraphContent, offsetMs: 0 });
        const id = yield* createAgentTestReply({
          content: mentionQuestion,
          offsetMs: 1,
          repliesToId: rootId,
        });

        const { turns, hints } = yield* assistanceEffects;

        expect(turns).toMatchObject([
          { payload: { sourceReplyId: id, mode: "explicit", repliesToId: rootId } },
        ]);
        expect(hints).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "schedules nothing for a follow-up without a mention in a thread it does not own",
    Effect.fn(
      function* () {
        const rootId = yield* createAgentTestReply({ content: validParagraphContent, offsetMs: 0 });
        const id = yield* createAgentTestReply({
          content: validParagraphContent,
          offsetMs: 1,
          repliesToId: rootId,
        });

        const { turns, hints, created } = yield* assistanceEffects;

        expect(turns).toEqual([]);
        expect(hints).toEqual([]);
        expect(created.map((properties) => properties?.comment_id)).toEqual([rootId, id]);
        expect(created.map((properties) => properties?.circle_agent_trigger)).toEqual([
          undefined,
          undefined,
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects an agent block before writing the reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            id,
            postId: testPostId(0),
            content: documentNode([
              textParagraphNode("Started a run"),
              makeAgentBlockNode({ kind: "run", id: createId() }),
            ]),
            createdAt: EVENT_TEST_TIME,
            eventId: createUlid(EVENT_TEST_TIME),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: memberCtx,
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPostComment.findUnique({ where: { id } });
        const { turns, hints, created } = yield* assistanceEffects;

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              argumentName: "content",
              message: "Only Reintersect can add a run or decision block",
            }),
          ),
        );
        expect(stored).toBeNull();
        expect(turns).toEqual([]);
        expect(hints).toEqual([]);
        expect(created).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

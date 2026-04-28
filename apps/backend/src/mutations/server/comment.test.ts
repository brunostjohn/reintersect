// @ts-expect-error: vitest exists at runtime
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
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit, ParseResult } from "effect";
import {
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "@/__test__";
import { commentServerMutators } from "@/mutations/server/comment";

describe("[zero.server] comment.create", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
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

        expect(result).toStrictEqual(Exit.fail(expect.any(ParseResult.ParseError)));
        if (Exit.isFailure(result)) {
          expect(result.cause.toString()).toContain("Invalid cuid2 ID");
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with InvalidTiptapContentError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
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

        expect(
          Equal.equals(
            result,
            Exit.fail(new InvalidTiptapContentError({ message: "Content is empty" })),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with InvalidTiptapContentError for content with placeholder nodes",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.create, {
          args: {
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

        expect(
          Equal.equals(
            result,
            Exit.fail(new InvalidTiptapContentError({ message: "Content has placeholder nodes" })),
          ),
        ).toBe(true);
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
        // Debounced: idempotency key contains "debounced", has delay
        expect(recomputeJobs[0]?.idempotencyKey).toContain("debounced");
        expect(recomputeJobs[0]?.options.delay).toBeDefined();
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
        expect(recomputeJobs[0]?.idempotencyKey).toContain("debounced");
        expect(recomputeJobs[0]?.options.delay).toBeDefined();
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { InvalidTiptapContentError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  createContentWithFile,
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "@/__test__";
import { commentServerMutators } from "@/mutations/server/comment";
import { postServerMutators } from "@/mutations/server/post";

const validTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Test Post" }] }],
};

// assertPostIdValid requires: id.length - 9 === slugifiedTitle.length, last 8 chars alphanumeric
// "Test Post" slugifies to "test-post" (9 chars), so id must be 18 chars
const TEST_POST_ID = "test-post-a1b2c3d4";

describe("[zero.server] post.create", () => {
  it.effect(
    "should fail with InvalidTiptapContentError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            id: TEST_POST_ID,
            title: validTitleContent,
            content: emptyContent,
            teamSlug: "frens",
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
        const result = yield* runMutator(postServerMutators.create, {
          args: {
            id: TEST_POST_ID,
            title: validTitleContent,
            content: filePlaceholderContent,
            teamSlug: "frens",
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

  it.effect(
    "should succeed and associate uploads on valid content with file nodes",
    Effect.fn(
      function* () {
        const fileUpload = yield* createFileUpload({ memberId: BRUNO_MEMBER_ID });

        const result = yield* runMutator(postServerMutators.create, {
          args: {
            id: TEST_POST_ID,
            title: validTitleContent,
            content: createContentWithFile(fileUpload.id),
            teamSlug: "frens",
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const updated = yield* db.fileUpload.findUnique({ where: { id: fileUpload.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(TEST_POST_ID);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] post.delete", () => {
  it.effect(
    "should mark uploads as MarkedForDeletion on post.delete",
    Effect.fn(
      function* () {
        const fileUpload = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const updated = yield* db.fileUpload.findUnique({ where: { id: fileUpload.id } });
        expect(updated?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark comment-attached uploads as MarkedForDeletion when post is deleted",
    Effect.fn(
      function* () {
        // Comments cascade-delete with the post at the DB level, so their
        // uploads are unreachable by the time post.delete runs unless we
        // snapshot them first. This guards against the regression.
        const ctx = {
          memberId: BRUNO_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: BRUNO_USER_ID,
        };
        const commentId = createId();

        const createCommentResult = yield* runMutator(commentServerMutators.create, {
          args: { id: commentId, postId: testPostId(0), content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);
        expect(Exit.isSuccess(createCommentResult)).toBe(true);

        const postUpload = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const commentUpload = yield* createFileUpload({
          uploadLocation: "Comment",
          locationId: commentId,
        });

        const result = yield* runMutator(postServerMutators.delete, {
          args: { postId: testPostId(0), teamSlug: "frens" },
          ctx,
        }).pipe(Effect.exit);
        expect(Exit.isSuccess(result)).toBe(true);

        const db = yield* PrismaService;
        const updatedPost = yield* db.fileUpload.findUnique({ where: { id: postUpload.id } });
        const updatedComment = yield* db.fileUpload.findUnique({ where: { id: commentUpload.id } });
        expect(updatedPost?.status).toBe("MarkedForDeletion");
        expect(updatedComment?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  documentNode,
  makeAgentBlockNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import {
  createContentWithFile,
  createContentWithFileAndImage,
  createContentWithImage,
  createFileUpload,
  createServerTestLayer,
  emptyContent,
  expectParseError,
  filePlaceholderContent,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const createComment = function* (postId?: string) {
  const db = yield* PrismaService;
  const id = createId();
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: postId ?? testPostId(0),
      content: validParagraphContent,
      authorId: BRUNO_MEMBER_ID,
    },
  });
  return id;
};

const MENTION_EDIT = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" how long is the window?")]),
]);

const MENTION_AGAIN = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" how long is the window now?")]),
]);

const seedReply = Effect.fn("test.seedReply")(function* (
  content: JSONContent,
  repliesToId?: string,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: { id, postId: testPostId(0), content, authorId: BRUNO_MEMBER_ID, repliesToId },
  });

  return id;
});

const editReply = (id: string, content: JSONContent) =>
  runMutator(commentServerMutators.edit, { args: { id, content }, ctx });

const scheduledNamed = Effect.fn("test.scheduledNamed")(function* (jobId: string) {
  const bgJobs = yield* BackgroundJobsTest;

  const scheduled = yield* bgJobs.getScheduledJobs;

  return scheduled.filter((job) => job.jobId === jobId);
});

describe("[zero.server] comment.edit", () => {
  it.effect(
    "should fail with invalid CUID for id",
    Effect.fn(
      function* () {
        const result = yield* runMutator(commentServerMutators.edit, {
          args: {
            id: "not-a-valid-cuid",
            content: validParagraphContent,
          },
          ctx,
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
        const id = yield* createComment();

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: emptyContent },
          ctx,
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
        const id = yield* createComment();

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: filePlaceholderContent },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should successfully edit a comment with valid content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();

        const updatedContent = {
          type: "doc" as const,
          content: [{ type: "paragraph", content: [{ type: "text", text: "Edited via server" }] }],
        };

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: updatedContent },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const edited = yield* db.teamMessageBoardPostComment
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(edited.content).toEqual(updatedContent);
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] comment.edit — file uploads", () => {
  it.effect(
    "should associate a file when editing a text-only comment to include a file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();
        const file = yield* createFileUpload();

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: createContentWithFile(file.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Comment");
        expect(updated?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should associate an image when editing a text-only comment to include an image",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: createContentWithImage(image.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updated?.uploadLocation).toBe("Comment");
        expect(updated?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should mark file for deletion when editing to remove the file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();
        const file = yield* createFileUpload({
          uploadLocation: "Comment",
          locationId: id,
        });

        // Verify file is associated
        const before = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(before?.uploadLocation).toBe("Comment");
        expect(before?.locationId).toBe(id);

        // Edit to remove the file (text-only content)
        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: validParagraphContent },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const after = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(after?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should replace file — mark old for deletion and associate new one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();
        const oldFile = yield* createFileUpload({
          fileName: "old.pdf",
          uploadLocation: "Comment",
          locationId: id,
        });
        const newFile = yield* createFileUpload({ fileName: "new.pdf" });

        // Edit to replace with new file
        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: createContentWithFile(newFile.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedOld = yield* db.fileUpload.findUnique({ where: { id: oldFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newFile.id } });
        expect(updatedOld?.status).toBe("MarkedForDeletion");
        expect(updatedNew?.uploadLocation).toBe("Comment");
        expect(updatedNew?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should keep existing file and associate a new one when both are in edited content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = yield* createComment();
        const existingFile = yield* createFileUpload({
          fileName: "existing.pdf",
          uploadLocation: "Comment",
          locationId: id,
        });
        const newImage = yield* createFileUpload({ mimeType: "image/png", fileName: "new.png" });

        // Edit to keep existing file and add new image
        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: createContentWithFileAndImage(existingFile.id, newImage.id) },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedExisting = yield* db.fileUpload.findUnique({ where: { id: existingFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newImage.id } });
        // Existing file should remain associated (not marked for deletion)
        expect(updatedExisting?.uploadLocation).toBe("Comment");
        expect(updatedExisting?.locationId).toBe(id);
        expect(updatedExisting?.status).toBe("Uploaded");
        // New image should be associated
        expect(updatedNew?.uploadLocation).toBe("Comment");
        expect(updatedNew?.locationId).toBe(id);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const AGENT_BLOCK_REJECTED = Exit.fail(
  new InvalidArgumentException({
    argumentName: "content",
    message: "Only Reintersect can add a run or decision block",
  }),
);

describe("[zero.server] comment.edit — circle agent", () => {
  it.effect(
    "answers under the reply when an edit adds a mention, instead of hinting",
    Effect.fn(
      function* () {
        const id = yield* seedReply(validParagraphContent);

        const result = yield* editReply(id, MENTION_EDIT).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* scheduledNamed("circle-agent-turn")).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-reply-${id}`,
            payload: {
              postId: testPostId(0),
              sourceReplyId: id,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: id,
            },
          }),
        ]);
        expect(yield* scheduledNamed("answer-reply-question")).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "answers under the thread root when an edit adds a mention to a nested reply",
    Effect.fn(
      function* () {
        const rootId = yield* seedReply(validParagraphContent);
        const id = yield* seedReply(validParagraphContent, rootId);

        yield* editReply(id, MENTION_EDIT);

        expect(yield* scheduledNamed("circle-agent-turn")).toMatchObject([
          {
            idempotencyKey: `circle-agent-reply-${id}`,
            payload: { sourceReplyId: id, mode: "explicit", repliesToId: rootId },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "starts nothing when an edit keeps the mention it already had, and still hints",
    Effect.fn(
      function* () {
        const id = yield* seedReply(MENTION_EDIT);

        yield* editReply(id, MENTION_AGAIN);

        expect(yield* scheduledNamed("circle-agent-turn")).toEqual([]);
        expect(yield* scheduledNamed("answer-reply-question")).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reuses the reply's own turn key when a removed mention comes back",
    Effect.fn(
      function* () {
        const id = yield* seedReply(MENTION_EDIT);

        yield* editReply(id, validParagraphContent);
        yield* editReply(id, MENTION_AGAIN);

        expect(yield* scheduledNamed("circle-agent-turn")).toMatchObject([
          { idempotencyKey: `circle-agent-reply-${id}` },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an agent block and leaves the reply unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const bgJobs = yield* BackgroundJobsTest;

        const id = yield* createComment();
        const result = yield* runMutator(commentServerMutators.edit, {
          args: {
            id,
            content: documentNode([
              textParagraphNode("Started a run"),
              makeAgentBlockNode({ kind: "run", id: createId() }),
            ]),
          },
          ctx,
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPostComment
          .findFirst({ where: { id } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(result).toStrictEqual(AGENT_BLOCK_REJECTED);
        expect(stored.content).toEqual(validParagraphContent);
        expect(stored.editedAt).toBeNull();
        expect(yield* bgJobs.getScheduledJobs).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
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
import { postServerMutators } from "#mutations/server/post";

const updatedTitleContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Updated Title" }] }],
};

const updatedContent = {
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text: "Updated body content" }] }],
};

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const MENTION_BODY = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" summarise the launch plan")]),
]);

const MENTION_BODY_AGAIN = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" summarise the launch plan again")]),
]);

const editOpeningPost = (content: JSONContent) =>
  runMutator(postServerMutators.edit, {
    args: { id: testPostId(0), title: updatedTitleContent, content },
    ctx,
  });

const scheduledTurns = Effect.gen(function* () {
  const bgJobs = yield* BackgroundJobsTest;

  const scheduled = yield* bgJobs.getScheduledJobs;

  return scheduled.filter((job) => job.jobId === "circle-agent-turn");
});

describe("[zero.server] post.edit", () => {
  it.effect(
    "should fail with ParseError for empty content",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: emptyContent,
          },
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
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: filePlaceholderContent,
          },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Content has placeholder nodes");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail with ParseError for empty title",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: emptyContent,
            content: validParagraphContent,
          },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Content is empty");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects mentions in edited post titles",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      type: "mention",
                      attrs: { id: BRUNO_MEMBER_ID, itemType: "person", text: "Bruno" },
                    },
                  ],
                },
              ],
            },
            content: validParagraphContent,
          },
          ctx,
        }).pipe(Effect.exit);

        expectParseError(result, "Mentions are not allowed in post titles");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should successfully edit a post with valid title and content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: updatedTitleContent,
            content: updatedContent,
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const edited = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: testPostId(0) } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(edited.title).toEqual(updatedTitleContent);
        expect(edited.content).toEqual(updatedContent);
        expect(edited.editedAt).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should fail when non-author tries to edit",
    Effect.fn(
      function* () {
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: updatedTitleContent,
            content: updatedContent,
          },
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects an agent block and leaves the conversation unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: testPostId(0) } })
          .pipe(Effect.andThen(Option.fromNullable));
        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: updatedTitleContent,
            content: documentNode([
              textParagraphNode("Started a run"),
              makeAgentBlockNode({ kind: "run", id: createId() }),
            ]),
          },
          ctx,
        }).pipe(Effect.exit);
        const after = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: testPostId(0) } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              argumentName: "content",
              message: "Only Reintersect can add a run or decision block",
            }),
          ),
        );
        expect(after.title).toEqual(before.title);
        expect(after.content).toEqual(before.content);
        expect(after.editedAt).toEqual(before.editedAt);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] post.edit — circle agent", () => {
  it.effect(
    "answers at the top level when an edit adds a mention to the opening post",
    Effect.fn(
      function* () {
        yield* editOpeningPost(MENTION_BODY);

        expect(yield* scheduledTurns).toEqual([
          expect.objectContaining({
            idempotencyKey: `circle-agent-post-${testPostId(0)}`,
            payload: {
              postId: testPostId(0),
              sourceReplyId: null,
              triggeredByMemberId: BRUNO_MEMBER_ID,
              mode: "explicit",
              repliesToId: null,
            },
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "starts nothing new when an edit keeps the mention, or has none",
    Effect.fn(
      function* () {
        yield* editOpeningPost(updatedContent);

        expect(yield* scheduledTurns).toEqual([]);

        yield* editOpeningPost(MENTION_BODY);
        yield* editOpeningPost(MENTION_BODY_AGAIN);

        expect(yield* scheduledTurns).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] post.edit — file uploads", () => {
  it.effect(
    "should associate a file when editing to include a file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const file = yield* createFileUpload();

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: createContentWithFile(file.id),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(testPostId(0));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should associate an image when editing to include an image",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: createContentWithImage(image.id),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updated = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(testPostId(0));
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
        const file = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const before = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(before?.uploadLocation).toBe("Post");
        expect(before?.locationId).toBe(testPostId(0));

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: validParagraphContent,
          },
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
        const oldFile = yield* createFileUpload({
          fileName: "old.pdf",
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const newFile = yield* createFileUpload({ fileName: "new.pdf" });

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: createContentWithFile(newFile.id),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedOld = yield* db.fileUpload.findUnique({ where: { id: oldFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newFile.id } });
        expect(updatedOld?.status).toBe("MarkedForDeletion");
        expect(updatedNew?.uploadLocation).toBe("Post");
        expect(updatedNew?.locationId).toBe(testPostId(0));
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
        const existingFile = yield* createFileUpload({
          fileName: "existing.pdf",
          uploadLocation: "Post",
          locationId: testPostId(0),
        });
        const newImage = yield* createFileUpload({ mimeType: "image/png", fileName: "new.png" });

        const result = yield* runMutator(postServerMutators.edit, {
          args: {
            id: testPostId(0),
            title: validParagraphContent,
            content: createContentWithFileAndImage(existingFile.id, newImage.id),
          },
          ctx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const updatedExisting = yield* db.fileUpload.findUnique({ where: { id: existingFile.id } });
        const updatedNew = yield* db.fileUpload.findUnique({ where: { id: newImage.id } });
        expect(updatedExisting?.uploadLocation).toBe("Post");
        expect(updatedExisting?.locationId).toBe(testPostId(0));
        expect(updatedExisting?.status).toBe("Uploaded");
        expect(updatedNew?.uploadLocation).toBe("Post");
        expect(updatedNew?.locationId).toBe(testPostId(0));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

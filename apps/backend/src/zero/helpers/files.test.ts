import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { BadRequestError, NotAllowedError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import {
  createAllDbsLayer,
  createContentWithFile,
  createContentWithFileAndImage,
  createFileUpload,
  runTransaction,
  validParagraphContent,
} from "#__test__/index";
import { associateUploads, deleteAssociatedUploads } from "#zero/helpers/files";

describe("associateUploads", () => {
  it.effect(
    "should do nothing when content has no file or image nodes",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", validParagraphContent),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should associate a single file upload to a Post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const file = yield* createFileUpload();
        const postId = `test-post-${createId()}`;

        yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", postId, createContentWithFile(file.id)),
        );

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(postId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should associate multiple uploads from content",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const file = yield* createFileUpload();
        const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });
        const postId = `test-post-${createId()}`;

        yield* runTransaction(
          associateUploads(
            BRUNO_MEMBER_ID,
            "Post",
            postId,
            createContentWithFileAndImage(file.id, image.id),
          ),
        );

        const updatedFile = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        const updatedImage = yield* db.fileUpload.findUnique({ where: { id: image.id } });
        expect(updatedFile?.uploadLocation).toBe("Post");
        expect(updatedFile?.locationId).toBe(postId);
        expect(updatedImage?.uploadLocation).toBe("Post");
        expect(updatedImage?.locationId).toBe(postId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should associate an upload referenced more than once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const file = yield* createFileUpload();
        const postId = `test-post-${createId()}`;
        const content = createContentWithFile(file.id).content ?? [];

        yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", postId, {
            type: "doc",
            content: [...content, ...content],
          }),
        );

        const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
        expect(updated?.uploadLocation).toBe("Post");
        expect(updated?.locationId).toBe(postId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with BadRequestError when content references nonexistent file IDs",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(
          associateUploads(
            BRUNO_MEMBER_ID,
            "Post",
            "post-123",
            createContentWithFile("nonexistent-id"),
          ),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new BadRequestError({ message: "File uploads not found" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with NotAllowedError when upload belongs to a different member",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({ memberId: FABIA_MEMBER_ID });

        const result = yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", createContentWithFile(file.id)),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedError({ message: "Upload does not belong to this member" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with NotAllowedError when upload is already associated",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: "existing-post",
        });

        const result = yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", "new-post", createContentWithFile(file.id)),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedError({ message: "Upload is already associated with another location" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail with BadRequestError when upload status is not Uploaded",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({ status: "Pending" });

        const result = yield* runTransaction(
          associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", createContentWithFile(file.id)),
        ).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new BadRequestError({ message: "Upload has not completed successfully" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("deleteAssociatedUploads", () => {
  it.effect(
    "should mark associated Uploaded files as MarkedForDeletion",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = `test-post-${createId()}`;
        const file1 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });
        const file2 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });

        yield* runTransaction(deleteAssociatedUploads("Post", postId));

        const updated1 = yield* db.fileUpload.findUnique({ where: { id: file1.id } });
        const updated2 = yield* db.fileUpload.findUnique({ where: { id: file2.id } });
        expect(updated1?.status).toBe("MarkedForDeletion");
        expect(updated2?.status).toBe("MarkedForDeletion");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not affect uploads for different locations",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postA = `test-post-a-${createId()}`;
        const postB = `test-post-b-${createId()}`;
        const fileA = yield* createFileUpload({ uploadLocation: "Post", locationId: postA });
        const fileB = yield* createFileUpload({ uploadLocation: "Post", locationId: postB });

        yield* runTransaction(deleteAssociatedUploads("Post", postA));

        const updatedA = yield* db.fileUpload.findUnique({ where: { id: fileA.id } });
        const updatedB = yield* db.fileUpload.findUnique({ where: { id: fileB.id } });
        expect(updatedA?.status).toBe("MarkedForDeletion");
        expect(updatedB?.status).toBe("Uploaded");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should not re-mark already Deleted or Pruned files",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = `test-post-${createId()}`;
        const deletedFile = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: postId,
          status: "Deleted",
        });
        const prunedFile = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: postId,
          status: "Pruned",
        });

        yield* runTransaction(deleteAssociatedUploads("Post", postId));

        const updatedDeleted = yield* db.fileUpload.findUnique({ where: { id: deletedFile.id } });
        const updatedPruned = yield* db.fileUpload.findUnique({ where: { id: prunedFile.id } });
        expect(updatedDeleted?.status).toBe("Deleted");
        expect(updatedPruned?.status).toBe("Pruned");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should succeed with no matching files",
    Effect.fn(
      function* () {
        const result = yield* runTransaction(
          deleteAssociatedUploads("Post", "nonexistent-post"),
        ).pipe(Effect.exit);

        expect(Exit.isSuccess(result)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { BadRequestError, NotAllowedError, NotFoundError } from "@reintersect/effect/errors";
import { S3TestLayer } from "@reintersect/effect/test";
import {
  createAllDbsLayer,
  createContentWithFile,
  createContentWithFileAndImage,
  validParagraphContent,
} from "@reintersect/zero/test";
import { Effect, Exit, Layer } from "effect";
import { createFileUpload } from "#__test__/fileUpload";
import { runInServerTransaction } from "#__test__/serverTransaction";
import {
  associateUploads,
  deleteAssociatedUploads,
  publishDraftUploads,
} from "#zero/helpers/files";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  BackgroundJobsTestLayer,
  S3TestLayer,
);

const assetSyncJob = (fileUploadId: string) =>
  expect.objectContaining({
    jobId: "sync-asset-to-meilisearch",
    payload: { fileUploadId },
    options: expect.objectContaining({
      deduplication: expect.objectContaining({ id: `asset:${fileUploadId}` }),
    }),
  });

const scheduledAssetSyncIds = Effect.gen(function* () {
  const backgroundJobs = yield* BackgroundJobsTest;
  const jobs = yield* backgroundJobs.getScheduledJobs;

  return jobs
    .filter(({ jobId }) => jobId === "sync-asset-to-meilisearch")
    .map(({ payload }) => (payload as { fileUploadId: string }).fileUploadId);
});

describe("associateUploads", () => {
  it.effect(
    "should do nothing when content has no file or image nodes",
    Effect.fn(function* () {
      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", validParagraphContent),
      ).pipe(Effect.exit);

      expect(Exit.isSuccess(result)).toBe(true);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should associate a single file upload to a Post",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload();
      const postId = `test-post-${createId()}`;

      yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", postId, createContentWithFile(file.id)),
      );

      const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
      expect(updated?.uploadLocation).toBe("Post");
      expect(updated?.locationId).toBe(postId);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should schedule an asset search sync for uploads associated to a Post or Comment",
    Effect.fn(function* () {
      const backgroundJobs = yield* BackgroundJobsTest;
      const postFile = yield* createFileUpload();
      const commentFile = yield* createFileUpload();

      yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", createId(), createContentWithFile(postFile.id)),
      );
      yield* runInServerTransaction(
        associateUploads(
          BRUNO_MEMBER_ID,
          "Comment",
          createId(),
          createContentWithFile(commentFile.id),
        ),
      );

      const jobs = yield* backgroundJobs.getScheduledJobs;
      expect(jobs).toContainEqual(assetSyncJob(postFile.id));
      expect(jobs).toContainEqual(assetSyncJob(commentFile.id));
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should not schedule an asset search sync for draft or message uploads",
    Effect.fn(function* () {
      const draftFile = yield* createFileUpload();
      const messageFile = yield* createFileUpload();

      yield* runInServerTransaction(
        associateUploads(
          BRUNO_MEMBER_ID,
          "PostDraft",
          createId(),
          createContentWithFile(draftFile.id),
        ),
      );
      yield* runInServerTransaction(
        associateUploads(
          BRUNO_MEMBER_ID,
          "Message",
          createId(),
          createContentWithFile(messageFile.id),
        ),
      );

      expect(yield* scheduledAssetSyncIds).toStrictEqual([]);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should associate multiple uploads from content",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload();
      const image = yield* createFileUpload({ mimeType: "image/png", fileName: "photo.png" });
      const postId = `test-post-${createId()}`;

      yield* runInServerTransaction(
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
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "places uploads in the circle and message they were attached to",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postFile = yield* createFileUpload();
      const commentFile = yield* createFileUpload();

      yield* runInServerTransaction(
        associateUploads(
          BRUNO_MEMBER_ID,
          "Post",
          ALL_HANDS_DISCUSSION_POST_ID,
          createContentWithFile(postFile.id),
        ),
      );
      yield* runInServerTransaction(
        associateUploads(
          BRUNO_MEMBER_ID,
          "Comment",
          ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
          createContentWithFile(commentFile.id),
        ),
      );

      const placement = { teamId: true, commentId: true } as const;
      const placedPostFile = yield* db.fileUpload.findUniqueOrThrow({
        where: { id: postFile.id },
        select: placement,
      });
      const placedCommentFile = yield* db.fileUpload.findUniqueOrThrow({
        where: { id: commentFile.id },
        select: placement,
      });

      expect(placedPostFile).toStrictEqual({ teamId: ALL_HANDS_TEAM_ID, commentId: null });
      expect(placedCommentFile).toStrictEqual({
        teamId: ALL_HANDS_TEAM_ID,
        commentId: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should associate an upload referenced more than once",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const file = yield* createFileUpload();
      const postId = `test-post-${createId()}`;
      const content = createContentWithFile(file.id).content ?? [];

      yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", postId, {
          type: "doc",
          content: [...content, ...content],
        }),
      );

      const updated = yield* db.fileUpload.findUnique({ where: { id: file.id } });
      expect(updated?.uploadLocation).toBe("Post");
      expect(updated?.locationId).toBe(postId);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should fail with BadRequestError when content references nonexistent file IDs",
    Effect.fn(function* () {
      const result = yield* runInServerTransaction(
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
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should fail with NotAllowedError when upload belongs to a different member",
    Effect.fn(function* () {
      const file = yield* createFileUpload({ memberId: FABIA_MEMBER_ID });

      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", createContentWithFile(file.id)),
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(new NotAllowedError({ message: "Upload does not belong to this member" })),
      );
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should reject an associated upload whose source no longer exists",
    Effect.fn(function* () {
      const file = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: "existing-post",
      });

      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", "new-post", createContentWithFile(file.id)),
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "Post not found, or you don't have access to it" })),
      );
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should fail with BadRequestError when upload status is not Uploaded",
    Effect.fn(function* () {
      const file = yield* createFileUpload({ status: "Pending" });

      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", "post-123", createContentWithFile(file.id)),
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(new BadRequestError({ message: "Upload has not completed successfully" })),
      );
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should associate a video upload to a Post",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const video = yield* createFileUpload({ mimeType: "video/mp4", fileName: "clip.mp4" });
      const postId = `test-post-${createId()}`;

      yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Post", postId, {
          type: "doc",
          content: [
            {
              type: "video",
              attrs: {
                id: video.id,
                title: "Demo",
                size: 1024,
                type: "video/mp4",
                durationMs: 12_000,
                aspectRatio: "16:9",
              },
            },
          ],
        }),
      );

      const updated = yield* db.fileUpload.findUnique({ where: { id: video.id } });
      expect(updated?.uploadLocation).toBe("Post");
      expect(updated?.locationId).toBe(postId);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should not associate the video a moment chip points at",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const sourcePostId = `test-post-${createId()}`;
      const video = yield* createFileUpload({
        mimeType: "video/mp4",
        fileName: "clip.mp4",
        uploadLocation: "Post",
        locationId: sourcePostId,
      });

      yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Comment", createId(), {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "videoMoment", attrs: { assetId: video.id, timeMs: 1000, label: "Demo" } },
              ],
            },
          ],
        }),
      );

      const updated = yield* db.fileUpload.findUnique({ where: { id: video.id } });
      expect(updated?.uploadLocation).toBe("Post");
      expect(updated?.locationId).toBe(sourcePostId);
      expect(yield* scheduledAssetSyncIds).toStrictEqual([]);
    }, Effect.provide(testLayer)),
  );
});

describe("deleteAssociatedUploads", () => {
  it.effect(
    "should mark associated Uploaded files as MarkedForDeletion",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postId = `test-post-${createId()}`;
      const file1 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });
      const file2 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });

      yield* runInServerTransaction(deleteAssociatedUploads("Post", postId));

      const updated1 = yield* db.fileUpload.findUnique({ where: { id: file1.id } });
      const updated2 = yield* db.fileUpload.findUnique({ where: { id: file2.id } });
      expect(updated1?.status).toBe("MarkedForDeletion");
      expect(updated2?.status).toBe("MarkedForDeletion");
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should schedule an asset search sync for each file marked for deletion",
    Effect.fn(function* () {
      const postId = `test-post-${createId()}`;
      const file1 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });
      const file2 = yield* createFileUpload({ uploadLocation: "Post", locationId: postId });

      yield* runInServerTransaction(deleteAssociatedUploads("Post", postId));

      const backgroundJobs = yield* BackgroundJobsTest;
      const jobs = yield* backgroundJobs.getScheduledJobs;
      expect(jobs).toContainEqual(assetSyncJob(file1.id));
      expect(jobs).toContainEqual(assetSyncJob(file2.id));
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should not affect uploads for different locations",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const postA = `test-post-a-${createId()}`;
      const postB = `test-post-b-${createId()}`;
      const fileA = yield* createFileUpload({ uploadLocation: "Post", locationId: postA });
      const fileB = yield* createFileUpload({ uploadLocation: "Post", locationId: postB });

      yield* runInServerTransaction(deleteAssociatedUploads("Post", postA));

      const updatedA = yield* db.fileUpload.findUnique({ where: { id: fileA.id } });
      const updatedB = yield* db.fileUpload.findUnique({ where: { id: fileB.id } });
      expect(updatedA?.status).toBe("MarkedForDeletion");
      expect(updatedB?.status).toBe("Uploaded");
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should not re-mark already Deleted or Pruned files",
    Effect.fn(function* () {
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

      yield* runInServerTransaction(deleteAssociatedUploads("Post", postId));

      const updatedDeleted = yield* db.fileUpload.findUnique({ where: { id: deletedFile.id } });
      const updatedPruned = yield* db.fileUpload.findUnique({ where: { id: prunedFile.id } });
      expect(updatedDeleted?.status).toBe("Deleted");
      expect(updatedPruned?.status).toBe("Pruned");
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "should succeed with no matching files",
    Effect.fn(function* () {
      const result = yield* runInServerTransaction(
        deleteAssociatedUploads("Post", "nonexistent-post"),
      ).pipe(Effect.exit);

      expect(Exit.isSuccess(result)).toBe(true);
    }, Effect.provide(testLayer)),
  );
});

describe("publishDraftUploads", () => {
  it.effect(
    "should schedule an asset search sync for transferred and discarded draft uploads",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const draftId = `test-draft-${createId()}`;
      const postId = `test-post-${createId()}`;
      const kept = yield* createFileUpload({ uploadLocation: "PostDraft", locationId: draftId });
      const dropped = yield* createFileUpload({
        uploadLocation: "PostDraft",
        locationId: draftId,
      });

      yield* runInServerTransaction(
        publishDraftUploads({
          memberId: BRUNO_MEMBER_ID,
          draftId,
          postId,
          content: createContentWithFile(kept.id),
        }),
      );

      const updatedKept = yield* db.fileUpload.findUnique({ where: { id: kept.id } });
      const updatedDropped = yield* db.fileUpload.findUnique({ where: { id: dropped.id } });
      expect(updatedKept?.uploadLocation).toBe("Post");
      expect(updatedKept?.locationId).toBe(postId);
      expect(updatedDropped?.status).toBe("MarkedForDeletion");

      const backgroundJobs = yield* BackgroundJobsTest;
      const jobs = yield* backgroundJobs.getScheduledJobs;
      expect(jobs).toContainEqual(assetSyncJob(kept.id));
      expect(jobs).toContainEqual(assetSyncJob(dropped.id));
    }, Effect.provide(testLayer)),
  );
});

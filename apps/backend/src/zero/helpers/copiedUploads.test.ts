import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  BadRequestError,
  GenericS3ErrorCause,
  NotAllowedError,
  S3Error,
} from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { S3Test } from "@reintersect/effect/test";
import { Effect, Exit, Option } from "effect";
import { createFileUpload, createServerTestLayer, testPostId } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { updateCopiedUploadContent } from "#zero/helpers/copiedUploads";
import {
  associateAddedUploads,
  associateUploads,
  publishDraftUploads,
  reassociateUploads,
} from "#zero/helpers/files";

const testLayer = createServerTestLayer({ seed: true });

describe("copyUpload", () => {
  it.effect(
    "reuses a draft copy across raw-source snapshots and publishes it after the source is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const source = yield* createFileUpload({
        mimeType: "image/png",
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const content = {
        type: "doc",
        content: [{ type: "image", attrs: { id: source.id, src: source.id } }],
      };
      const draft = yield* db.postDraft.create({
        data: {
          id: createId(),
          memberId: BRUNO_MEMBER_ID,
          title: { type: "doc", content: [] },
          content,
        },
      });
      const save = associateAddedUploads({
        memberId: BRUNO_MEMBER_ID,
        location: "PostDraft",
        locationId: draft.id,
        content,
      });
      yield* runInServerTransaction(save);
      const copy = yield* db.fileUpload.findFirstOrThrow({ where: { locationId: draft.id } });
      expect(copy.copiedFromId).toBe(source.id);

      yield* db.postDraft.update({ where: { id: draft.id }, data: { content } });
      yield* runInServerTransaction(save);
      expect(yield* db.fileUpload.count({ where: { locationId: draft.id } })).toBe(1);

      yield* db.fileUpload.delete({ where: { id: source.id } });
      yield* db.postDraft.update({ where: { id: draft.id }, data: { content } });
      yield* runInServerTransaction(save);
      const copiedContent = {
        type: "doc",
        content: [{ type: "image", attrs: { id: copy.id, src: copy.id } }],
      };
      const saved = yield* db.postDraft.findUniqueOrThrow({ where: { id: draft.id } });
      expect(saved.content).toStrictEqual(copiedContent);

      const postId = testPostId(1);
      yield* db.teamMessageBoardPost.update({ where: { id: postId }, data: { content } });
      yield* runInServerTransaction(
        publishDraftUploads({ memberId: BRUNO_MEMBER_ID, draftId: draft.id, postId, content }),
      );

      const published = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
      expect(published.content).toStrictEqual(copiedContent);
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: copy.id } })).toMatchObject({
        status: "Uploaded",
        uploadLocation: "Post",
        locationId: postId,
      });
      expect(yield* s3.getCopiedFiles).toHaveLength(1);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "copies a pasted post image when publishing a draft and transfers the draft's own upload",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const source = yield* createFileUpload({
        mimeType: "image/png",
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const draftId = createId();
      const owned = yield* createFileUpload({ uploadLocation: "PostDraft", locationId: draftId });
      const image = { type: "image", attrs: { id: source.id, src: source.id } };
      const file = { type: "file", attrs: { id: owned.id } };
      const content = { type: "doc", content: [image, file] };
      yield* db.postDraft.create({
        data: {
          id: draftId,
          memberId: BRUNO_MEMBER_ID,
          title: { type: "doc", content: [] },
          content,
        },
      });
      const postId = testPostId(1);
      yield* db.teamMessageBoardPost.update({ where: { id: postId }, data: { content } });

      yield* runInServerTransaction(
        publishDraftUploads({ memberId: BRUNO_MEMBER_ID, draftId, postId, content }),
      );

      const copied = yield* db.fileUpload.findFirstOrThrow({
        where: { locationId: postId, id: { not: owned.id } },
      });
      const published = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
      expect(published.content).toStrictEqual({
        type: "doc",
        content: [{ ...image, attrs: { id: copied.id, src: copied.id } }, file],
      });
      expect(copied.status).toBe("Uploaded");
      expect(copied.id).not.toBe(source.id);
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: source.id } })).toStrictEqual(
        source,
      );
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: owned.id } })).toMatchObject({
        uploadLocation: "Post",
        locationId: postId,
        status: "Uploaded",
      });
      expect(yield* s3.getCopiedFiles).toHaveLength(1);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "rolls back the copy row when S3 fails and preserves the source",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Service;

      const source = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const content = {
        type: "doc",
        content: [{ type: "image", attrs: { id: source.id, src: source.id } }],
      };
      const comment = yield* db.teamMessageBoardPostComment.create({
        data: { content, postId: testPostId(0), authorId: BRUNO_MEMBER_ID },
      });
      const locationId = comment.id;
      const failure = new S3Error({
        cause: new GenericS3ErrorCause({
          message: "Copy failed",
          method: "copyFile",
          originalError: Option.none(),
        }),
      });
      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Comment", locationId, content),
      ).pipe(
        Effect.provideService(S3Service, { ...s3, copyFile: () => Effect.fail(failure) }),
        Effect.exit,
      );

      expect(result).toStrictEqual(Exit.fail(failure));
      expect(yield* db.fileUpload.count({ where: { locationId } })).toBe(0);
      const unchanged = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: locationId },
      });
      expect(unchanged.content).toStrictEqual(content);
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: source.id } })).toStrictEqual(
        source,
      );
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "does not retain the destination row when a later mutation failure rolls back",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const source = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const content = {
        type: "doc",
        content: [{ type: "image", attrs: { id: source.id, src: source.id } }],
      };
      const comment = yield* db.teamMessageBoardPostComment.create({
        data: { content, postId: testPostId(0), authorId: BRUNO_MEMBER_ID },
      });
      const locationId = comment.id;
      const failure = new BadRequestError({ message: "Later mutation validation failed" });
      const result = yield* runInServerTransaction(
        associateUploads(BRUNO_MEMBER_ID, "Comment", locationId, content).pipe(
          Effect.andThen(Effect.fail(failure)),
        ),
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.fail(failure));
      expect(yield* db.fileUpload.count({ where: { locationId } })).toBe(0);
      const unchanged = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: locationId },
      });
      expect(unchanged.content).toStrictEqual(content);
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: source.id } })).toStrictEqual(
        source,
      );
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "copies another member's accessible post image and file into independent reply uploads",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      yield* Effect.forEach(
        [
          { fileName: "photo.png", mimeType: "image/png", nodeType: "image" },
          { fileName: "notes.txt", mimeType: "text/plain", nodeType: "file" },
        ],
        Effect.fn(function* ({ nodeType, ...metadata }) {
          const source = yield* createFileUpload({
            ...metadata,
            memberId: BRUNO_MEMBER_ID,
            uploadLocation: "Post",
            locationId: testPostId(0),
          });
          const node = {
            type: nodeType,
            attrs: {
              id: source.id,
              ...(nodeType === "image" ? { src: source.id } : {}),
              alt: "Photo",
            },
          };
          const content = { type: "doc", content: [node, node] };
          const comment = yield* db.teamMessageBoardPostComment.create({
            data: { content, postId: testPostId(0), authorId: AUSTIN_MEMBER_ID },
          });
          const locationId = comment.id;
          yield* runInServerTransaction(
            associateUploads(AUSTIN_MEMBER_ID, "Comment", locationId, content).pipe(
              Effect.tap(() =>
                s3.getCopiedFiles.pipe(
                  Effect.map((copies) =>
                    expect(copies).toContainEqual(
                      expect.objectContaining({ sourceKey: source.objectUrl }),
                    ),
                  ),
                ),
              ),
            ),
          );

          const copy = yield* db.fileUpload.findFirstOrThrow({ where: { locationId } });
          const { id } = copy;
          const unchanged = yield* db.fileUpload.findUniqueOrThrow({ where: { id: source.id } });
          expect(id).not.toBe(source.id);
          expect(copy).toMatchObject({
            ...metadata,
            memberId: AUSTIN_MEMBER_ID,
            uploadLocation: "Comment",
            locationId,
            bucket: "aphrodite",
            objectUrl: `${REINTERSECT_ORG_ID}/files/${id}`,
            status: "Uploaded",
            fileSize: source.fileSize,
          });
          expect(unchanged).toStrictEqual(source);
          expect(yield* s3.getCopiedFiles).toContainEqual({
            sourceBucket: source.bucket,
            sourceKey: source.objectUrl,
            bucket: "aphrodite",
            key: copy.objectUrl,
          });
          const copiedNode = {
            ...node,
            attrs: { ...node.attrs, id, ...(nodeType === "image" ? { src: id } : {}) },
          };
          const copiedContent = { type: "doc", content: [copiedNode, copiedNode] };
          const updatedComment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: locationId },
          });
          expect(updatedComment.content).toStrictEqual(copiedContent);

          yield* runInServerTransaction(
            reassociateUploads(AUSTIN_MEMBER_ID, "Comment", locationId, copiedContent),
          );
          expect(yield* db.fileUpload.count({ where: { locationId } })).toBe(1);
        }),
      );
      expect(yield* s3.getCopiedFiles).toHaveLength(2);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "rejects an inaccessible source before creating a row or copying its object",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const source = yield* createFileUpload({
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const locationId = createId();
      const result = yield* runInServerTransaction(
        associateUploads(FABIA_MEMBER_ID, "Comment", locationId, {
          type: "doc",
          content: [{ type: "image", attrs: { id: source.id } }],
        }),
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(
        Exit.fail(new NotAllowedError({ message: "You don't have access to this post" })),
      );
      expect(yield* db.fileUpload.count({ where: { locationId } })).toBe(0);
      expect(yield* s3.getCopiedFiles).toStrictEqual([]);
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: source.id } })).toStrictEqual(
        source,
      );
    }, Effect.provide(testLayer)),
  );
});

describe("updateCopiedUploadContent", () => {
  it.effect(
    "remaps repeated and nested upload references while preserving other node IDs and attributes",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const sourceId = createId();
      const copyId = createId();
      const image = {
        type: "image",
        attrs: { id: sourceId, src: sourceId, alt: "Photo", width: 320 },
      };
      const untouched = { type: "paragraph", attrs: { id: sourceId }, content: [] };
      const content = {
        type: "doc",
        content: [image, { type: "blockquote", content: [image] }, untouched],
      };
      const comment = yield* db.teamMessageBoardPostComment.create({
        data: {
          content,
          postId: testPostId(0),
          authorId: BRUNO_MEMBER_ID,
        },
      });

      yield* runInServerTransaction(
        updateCopiedUploadContent({
          location: "Comment",
          locationId: comment.id,
          copies: new Map([[sourceId, copyId]]),
        }),
      );

      const updated = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: comment.id },
      });
      const copiedImage = { ...image, attrs: { ...image.attrs, id: copyId, src: copyId } };
      expect(updated.content).toStrictEqual({
        type: "doc",
        content: [copiedImage, { type: "blockquote", content: [copiedImage] }, untouched],
      });
      expect(image.attrs.id).toBe(sourceId);
    }, Effect.provide(testLayer)),
  );
});

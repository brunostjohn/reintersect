import type { UploadLocation } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { BadRequestError } from "@reintersect/effect/errors";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import { hasAccessToFile, S3Service } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import {
  getUploadAssetIds,
  UPLOAD_NODE_TYPES,
} from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { scheduleImageTransform } from "#imageTransforms";
import { scheduleAssetSync } from "#meilisearchSync";

interface UploadPlacement {
  readonly teamId?: string | null;
  readonly commentId?: string;
  readonly memberChatMessageId?: string;
}

export const uploadPlacement = Effect.fn("files.uploadPlacement")(function* (
  location: UploadLocation,
  locationId: string,
) {
  const tx = yield* TransactionService;

  return yield* Match.value(location).pipe(
    Match.when("Post", () =>
      tx.run(builder.teamMessageBoardPost.where("id", locationId).one()).pipe(
        Effect.map((post) =>
          Option.match(Option.fromNullable(post), {
            onNone: (): UploadPlacement => ({}),
            onSome: ({ teamId }): UploadPlacement => ({ teamId }),
          }),
        ),
      ),
    ),
    Match.when("Comment", () =>
      tx
        .run(builder.teamMessageBoardPostComment.where("id", locationId).related("post").one())
        .pipe(
          Effect.map((comment) =>
            Option.match(Option.fromNullable(comment), {
              onNone: (): UploadPlacement => ({}),
              onSome: (row): UploadPlacement => ({
                commentId: row.id,
                teamId: Option.fromNullable(row.teamId).pipe(
                  Option.orElse(() =>
                    Option.map(Option.fromNullable(row.post), ({ teamId }) => teamId),
                  ),
                  Option.getOrNull,
                ),
              }),
            }),
          ),
        ),
    ),
    Match.when("Message", () =>
      tx.run(builder.memberChatMessage.where("id", locationId).one()).pipe(
        Effect.map((message) =>
          Option.match(Option.fromNullable(message), {
            onNone: (): UploadPlacement => ({}),
            onSome: ({ id }): UploadPlacement => ({ memberChatMessageId: id }),
          }),
        ),
      ),
    ),
    Match.orElse(() => Effect.succeed<UploadPlacement>({})),
  );
});

interface CopyUploadOptions {
  memberId: string;
  sourceId: string;
  location: UploadLocation;
  locationId: string;
  placement: UploadPlacement;
}

export const copyUpload = Effect.fn("files.copyUpload")(function* (options: CopyUploadOptions) {
  const tx = yield* TransactionService;
  const s3 = yield* S3Service;

  yield* hasAccessToFile({ fileId: options.sourceId, memberId: options.memberId });
  const source = yield* tx
    .run(builder.fileUpload.where("id", options.sourceId).one())
    .pipe(Effect.andThen(Option.fromNullable));
  const member = yield* tx
    .run(builder.member.where("id", options.memberId).where("deactivated", false).one())
    .pipe(Effect.andThen(Option.fromNullable));
  const bucket = yield* Schema.decodeUnknown(Schema.Literal("aphrodite", "apollo"))(
    source.bucket,
  ).pipe(
    Effect.catchTag(
      "ParseError",
      () => new BadRequestError({ message: "This upload cannot be copied" }),
    ),
  );
  const id = createId();
  const objectUrl = `${member.organizationId}/files/${id}`;
  const now = yield* Clock.currentTimeMillis;

  yield* tx.mutate.fileUpload.insert({
    id,
    memberId: options.memberId,
    copiedFromId: source.id,
    uploadLocation: options.location,
    locationId: options.locationId,
    ...options.placement,
    bucket: "aphrodite",
    objectUrl,
    status: "Uploaded",
    fileName: source.fileName,
    mimeType: source.mimeType,
    fileSize: source.fileSize,
    width: source.width,
    height: source.height,
    blurhash: source.blurhash,
    pageCount: source.pageCount,
    renderedPageCount: 0,
    transformRevision: 0,
    imageAnimated: source.imageAnimated,
    transformStatus: isTransformableFile(source) ? "Pending" : null,
    createdAt: now,
    updatedAt: now,
  });

  yield* s3.copyFile({
    sourceBucket: bucket,
    sourceKey: source.objectUrl,
    bucket: "aphrodite",
    key: objectUrl,
  });
  yield* defer(scheduleImageTransform({ _tag: "file", fileUploadId: id }), scheduleAssetSync(id));

  return id;
});

interface ExistingUploadCopy {
  id: string;
  copiedFromId: string | null;
  status: string;
}

export const existingUploadCopies = (
  uploads: readonly ExistingUploadCopy[],
  content: JSONContent,
) => {
  const referencedIds = getUploadAssetIds(content);

  return new Map(
    uploads.flatMap((upload) =>
      upload.copiedFromId !== null &&
      referencedIds.includes(upload.copiedFromId) &&
      upload.status === "Uploaded"
        ? [[upload.copiedFromId, upload.id] as const]
        : [],
    ),
  );
};

const remapUploads = (node: JSONContent, copies: ReadonlyMap<string, string>): JSONContent => {
  const id = node.attrs?.id;
  const copyId =
    node.type && UPLOAD_NODE_TYPES.some((type) => type === node.type) ? copies.get(id) : undefined;

  return {
    ...node,
    ...(copyId
      ? { attrs: { ...node.attrs, id: copyId, ...(node.type === "image" ? { src: copyId } : {}) } }
      : {}),
    ...(node.content ? { content: node.content.map((child) => remapUploads(child, copies)) } : {}),
  };
};

interface UpdateCopiedUploadContentOptions {
  location: UploadLocation;
  locationId: string;
  copies: ReadonlyMap<string, string>;
}

export const updateCopiedUploadContent = Effect.fn("files.updateCopiedUploadContent")(function* (
  options: UpdateCopiedUploadContentOptions,
) {
  const tx = yield* TransactionService;

  if (options.copies.size === 0) return;

  const document = yield* Match.value(options.location).pipe(
    Match.when("Post", () =>
      tx.run(builder.teamMessageBoardPost.where("id", options.locationId).one()),
    ),
    Match.when("Comment", () =>
      tx.run(builder.teamMessageBoardPostComment.where("id", options.locationId).one()),
    ),
    Match.when("Message", () =>
      tx.run(builder.memberChatMessage.where("id", options.locationId).one()),
    ),
    Match.when("PostDraft", () => tx.run(builder.postDraft.where("id", options.locationId).one())),
    Match.when("ChatArchive", () =>
      Effect.fail(new BadRequestError({ message: "Chat archives cannot be edited" })),
    ),
    Match.whenOr("IntegrationBlock", "IntegrationBlockMirror", () =>
      Effect.fail(new BadRequestError({ message: "Integration blocks cannot be edited" })),
    ),
    Match.exhaustive,
    Effect.andThen(Option.fromNullable),
  );
  const update = {
    id: options.locationId,
    content: remapUploads(document.content as JSONContent, options.copies),
  };

  yield* Match.value(options.location).pipe(
    Match.when("Post", () => tx.mutate.teamMessageBoardPost.update(update)),
    Match.when("Comment", () => tx.mutate.teamMessageBoardPostComment.update(update)),
    Match.when("Message", () => tx.mutate.memberChatMessage.update(update)),
    Match.when("PostDraft", () => tx.mutate.postDraft.update(update)),
    Match.when("ChatArchive", () =>
      Effect.fail(new BadRequestError({ message: "Chat archives cannot be edited" })),
    ),
    Match.whenOr("IntegrationBlock", "IntegrationBlockMirror", () =>
      Effect.fail(new BadRequestError({ message: "Integration blocks cannot be edited" })),
    ),
    Match.exhaustive,
  );
});

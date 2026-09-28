import type { JSONContent } from "@tiptap/core";
import type { ClaimedSlackFile } from "#slackImport/fileDownload";
import { PrismaService } from "@reintersect/database";
import { Prisma as PrismaSql } from "@reintersect/database/generatedClient";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Duration, Effect, Option, Order } from "effect";
import { SLACK_FILE_PACE } from "#slackImport/constants";
import { replaceSlackFileLink, slackFileNode } from "#slackImport/promotionContent";

interface PatchDocumentOptions {
  readonly content: JSONContent;
  readonly type: "posts" | "comments";
  readonly permalink: string;
  readonly node: JSONContent;
}

const patchDocument = ({ content, type, permalink, node }: PatchDocumentOptions) => {
  const patched = replaceSlackFileLink(content, { permalink, node });

  if (patched === content) return Effect.succeed(Option.none<JSONContent>());

  return validateTiptapDocument({ type, document: patched }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ParseError", () => Effect.succeed(Option.none<JSONContent>())),
  );
};

interface PatchedTarget {
  readonly postId: string;
  readonly uploadLocation: "Post" | "Comment";
  readonly locationId: string;
}

interface PatchPromotedMessageOptions {
  readonly postId: string | null;
  readonly commentId: string | null;
  readonly permalink: string;
  readonly node: JSONContent;
}

const patchPromotedMessage = Effect.fn("slackImport.patchPromotedMessage")(function* ({
  postId,
  commentId,
  permalink,
  node,
}: PatchPromotedMessageOptions) {
  const db = yield* PrismaService;

  if (postId !== null) {
    yield* db.$queryRaw(
      PrismaSql.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${postId} FOR UPDATE`,
    );

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: { content: true },
    });
    const patched = yield* patchDocument({ content: post.content, type: "posts", permalink, node });

    if (Option.isNone(patched)) return Option.none<PatchedTarget>();

    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { content: patched.value },
    });

    return Option.some<PatchedTarget>({ postId, uploadLocation: "Post", locationId: postId });
  }

  if (commentId === null) return Option.none<PatchedTarget>();

  yield* db.$queryRaw(
    PrismaSql.sql`SELECT "id" FROM "TeamMessageBoardPostComment" WHERE "id" = ${commentId} FOR UPDATE`,
  );

  const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: commentId },
    select: { content: true, postId: true },
  });
  const patched = yield* patchDocument({
    content: comment.content,
    type: "comments",
    permalink,
    node,
  });

  if (Option.isNone(patched)) return Option.none<PatchedTarget>();

  yield* db.teamMessageBoardPostComment.update({
    where: { id: commentId },
    data: { content: patched.value },
  });

  return Option.some<PatchedTarget>({
    postId: comment.postId,
    uploadLocation: "Comment",
    locationId: commentId,
  });
});

interface CommitDownloadedFileOptions {
  readonly file: ClaimedSlackFile;
  readonly fileUploadId: string;
  readonly sizeBytes: number;
}

export const commitDownloadedFile = Effect.fn("slackImport.commitDownloadedFile")(function* ({
  file,
  fileUploadId,
  sizeBytes,
}: CommitDownloadedFileOptions) {
  const db = yield* PrismaService;

  const { importId, slackFileId } = file;
  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const references = yield* db.slackArchiveMessageFile.findMany({
        where: { importId, slackFileId },
        select: { messageId: true },
      });
      const messageIds = Array.dedupe([
        file.firstMessageId,
        ...Array.sort(
          Array.map(references, ({ messageId }) => messageId),
          Order.string,
        ),
      ]);

      yield* db.$queryRaw(
        PrismaSql.sql`SELECT "id" FROM "SlackArchiveMessage" WHERE "id" IN (${PrismaSql.join(Array.sort(messageIds, Order.string))}) ORDER BY "id" FOR UPDATE`,
      );

      const messages = yield* db.slackArchiveMessage.findMany({
        where: { id: { in: messageIds } },
        select: { id: true, postId: true, commentId: true },
      });
      const targets = Array.filterMap(messageIds, (id) =>
        Array.findFirst(messages, (message) => message.id === id),
      );

      yield* db.fileUpload.update({
        where: { id: fileUploadId },
        data: { status: "Uploaded", fileSize: sizeBytes },
      });
      yield* db.slackImportFile.update({
        where: { id: file.id },
        data: { status: "uploaded", fileUploadId, lastErrorCode: null },
      });
      yield* db.slackArchiveMessageFile.updateMany({
        where: { importId, slackFileId },
        data: { status: "uploaded", fileUploadId },
      });

      const remaining = yield* db.slackImportFile.count({
        where: { importId, status: { in: ["pending", "downloading"] } },
      });

      yield* db.slackImport.update({
        where: { id: importId },
        data: {
          filesDownloaded: { increment: 1 },
          filesBytes: { increment: sizeBytes },
          filesEstimatedEndAt: new Date(now + remaining * Duration.toMillis(SLACK_FILE_PACE)),
        },
      });

      const node = slackFileNode({
        fileUploadId,
        name: file.name,
        mimetype: file.mimetype,
        sizeBytes,
      });
      const patched = yield* Option.match(Option.fromNullable(file.permalink), {
        onNone: () => Effect.succeed<ReadonlyArray<PatchedTarget>>([]),
        onSome: (permalink) =>
          Effect.forEach(targets, ({ postId, commentId }) =>
            patchPromotedMessage({ postId, commentId, permalink, node }),
          ).pipe(Effect.map(Array.getSomes)),
      });

      yield* Option.match(Array.head(patched), {
        onNone: () => Effect.void,
        onSome: ({ uploadLocation, locationId }) =>
          db.fileUpload.update({
            where: { id: fileUploadId },
            data: { uploadLocation, locationId },
          }),
      });

      return Array.dedupe(Array.map(patched, ({ postId }) => postId));
    }),
  );
});

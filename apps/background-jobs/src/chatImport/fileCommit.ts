import type { JSONContent } from "@tiptap/core";
import type { ClaimedImportFile } from "#chatImport/fileQueue";
import { PrismaService } from "@reintersect/database";
import { Prisma as PrismaSql } from "@reintersect/database/generatedClient";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Duration, Effect, Option, Order } from "effect";
import { SLACK_FILE_PACE } from "#chatImport/constants";
import { replaceSlackFileLink, slackFileNode } from "#chatImport/promotionContent";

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
  readonly postId: Option.Option<string>;
  readonly teamId: string;
  readonly uploadLocation: "Post" | "Comment";
  readonly locationId: string;
}

interface PatchPromotedMessageOptions {
  readonly postId: string | null;
  readonly commentId: string | null;
  readonly permalink: Option.Option<string>;
  readonly node: JSONContent;
}

interface PatchChatMessageOptions {
  readonly commentId: string;
  readonly teamId: string;
  readonly content: JSONContent;
  readonly permalink: Option.Option<string>;
  readonly node: JSONContent;
}

const patchChatMessage = Effect.fn("chatImport.patchChatMessage")(function* ({
  commentId,
  teamId,
  content,
  permalink,
  node,
}: PatchChatMessageOptions) {
  const db = yield* PrismaService;

  const patched = yield* Option.match(permalink, {
    onNone: () => Effect.succeed(Option.none<JSONContent>()),
    onSome: (link) => patchDocument({ content, type: "comments", permalink: link, node }),
  });

  yield* Effect.transposeMapOption(patched, (document) =>
    db.teamMessageBoardPostComment.update({
      where: { id: commentId },
      data: { content: document },
    }),
  );

  return Option.some<PatchedTarget>({
    postId: Option.none(),
    teamId,
    uploadLocation: "Comment",
    locationId: commentId,
  });
});

const patchPromotedMessage = Effect.fn("chatImport.patchPromotedMessage")(function* ({
  postId,
  commentId,
  permalink,
  node,
}: PatchPromotedMessageOptions) {
  const db = yield* PrismaService;

  if (postId !== null) {
    if (Option.isNone(permalink)) return Option.none<PatchedTarget>();

    yield* db.$queryRaw(
      PrismaSql.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${postId} FOR UPDATE`,
    );

    const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
      where: { id: postId },
      select: { content: true, teamId: true },
    });
    const patched = yield* patchDocument({
      content: post.content,
      type: "posts",
      permalink: permalink.value,
      node,
    });

    if (Option.isNone(patched)) return Option.none<PatchedTarget>();

    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { content: patched.value },
    });

    return Option.some<PatchedTarget>({
      postId: Option.some(postId),
      teamId: post.teamId,
      uploadLocation: "Post",
      locationId: postId,
    });
  }

  if (commentId === null) return Option.none<PatchedTarget>();

  yield* db.$queryRaw(
    PrismaSql.sql`SELECT "id" FROM "TeamMessageBoardPostComment" WHERE "id" = ${commentId} FOR UPDATE`,
  );

  const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id: commentId },
    select: {
      content: true,
      teamId: true,
      post: { select: { id: true, teamId: true } },
      streamEntry: { select: { id: true } },
    },
  });
  const filed = comment.post;
  const chatTeamId = Option.filter(
    Option.fromNullable(comment.teamId),
    () => comment.streamEntry !== null,
  );

  if (Option.isSome(chatTeamId)) {
    return yield* patchChatMessage({
      commentId,
      teamId: chatTeamId.value,
      content: comment.content,
      permalink,
      node,
    });
  }

  if (filed === null || Option.isNone(permalink)) return Option.none<PatchedTarget>();

  const patched = yield* patchDocument({
    content: comment.content,
    type: "comments",
    permalink: permalink.value,
    node,
  });

  if (Option.isNone(patched)) return Option.none<PatchedTarget>();

  yield* db.teamMessageBoardPostComment.update({
    where: { id: commentId },
    data: { content: patched.value },
  });

  return Option.some<PatchedTarget>({
    postId: Option.some(filed.id),
    teamId: filed.teamId,
    uploadLocation: "Comment",
    locationId: commentId,
  });
});

interface CommitDownloadedFileOptions {
  readonly file: ClaimedImportFile;
  readonly fileUploadId: string;
  readonly sizeBytes: number;
}

export const commitDownloadedFile = Effect.fn("chatImport.commitDownloadedFile")(function* ({
  file,
  fileUploadId,
  sizeBytes,
}: CommitDownloadedFileOptions) {
  const db = yield* PrismaService;

  const { importId, sourceFileId } = file;
  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const references = yield* db.chatArchiveMessageFile.findMany({
        where: { importId, sourceFileId },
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
        PrismaSql.sql`SELECT "id" FROM "ChatArchiveMessage" WHERE "id" IN (${PrismaSql.join(Array.sort(messageIds, Order.string))}) ORDER BY "id" FOR UPDATE`,
      );

      const messages = yield* db.chatArchiveMessage.findMany({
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
      yield* db.chatImportFile.update({
        where: { id: file.id },
        data: { status: "uploaded", fileUploadId, lastErrorCode: null },
      });
      yield* db.chatArchiveMessageFile.updateMany({
        where: { importId, sourceFileId },
        data: { status: "uploaded", fileUploadId },
      });

      const remaining = yield* db.chatImportFile.count({
        where: { importId, status: { in: ["pending", "downloading"] } },
      });

      yield* db.chatImport.update({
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
      const permalink = Option.fromNullable(file.permalink);
      const patched = yield* Effect.forEach(targets, ({ postId, commentId }) =>
        patchPromotedMessage({ postId, commentId, permalink, node }),
      ).pipe(Effect.map(Array.getSomes));

      yield* Option.match(Array.head(patched), {
        onNone: () => Effect.void,
        onSome: ({ uploadLocation, locationId, teamId }) =>
          db.fileUpload.update({
            where: { id: fileUploadId },
            data: {
              uploadLocation,
              locationId,
              teamId,
              commentId: uploadLocation === "Comment" ? locationId : null,
            },
          }),
      });

      return Array.dedupe(Array.filterMap(patched, ({ postId }) => postId));
    }),
  );
});

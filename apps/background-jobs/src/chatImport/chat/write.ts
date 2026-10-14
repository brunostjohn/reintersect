import type { ChatChunkPlan } from "#chatImport/chat/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Equal, Schema } from "effect";
import { uploadedFileKeys } from "#chatImport/promotionPlan";

const CHAT_CHUNK_TRANSACTION_TIMEOUT = Duration.seconds(30);

export class ChatCircleNotChatError extends Schema.TaggedError<ChatCircleNotChatError>()(
  "ChatCircleNotChatError",
  { teamId: Schema.String },
) {}

export class ChatChunkConflict extends Schema.TaggedError<ChatChunkConflict>()(
  "ChatChunkConflict",
  { teamId: Schema.String },
) {}

export class ChatChunkStale extends Schema.TaggedError<ChatChunkStale>()("ChatChunkStale", {
  teamId: Schema.String,
}) {}

const LockedTeams = Schema.Array(Schema.Struct({ kind: Schema.String }));

const LockedRows = Schema.Array(Schema.Struct({ id: Schema.String }));

interface WriteChatChunkOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly plan: ChatChunkPlan;
  readonly materializedAt: Date;
}

export const writeChatChunk = Effect.fn("chatImport.chat.writeChunk")(function* ({
  importId,
  teamId,
  plan,
  materializedAt,
}: WriteChatChunkOptions) {
  const db = yield* PrismaService;

  const { comments, entries, reactions, uploads, duplicateArchiveIds } = plan;
  const linkedIds = Array.map(comments, ({ archiveId }) => archiveId);
  const archiveIds = [...linkedIds, ...duplicateArchiveIds];

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.chat.comments": comments.length,
    "chat_import.chat.duplicates": duplicateArchiveIds.length,
    "chat_import.chat.reactions": reactions.length,
  });

  if (!Array.isNonEmptyReadonlyArray(archiveIds)) return 0;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const teams = yield* db
        .$queryRaw(
          Prisma.sql`SELECT "kind"::text AS "kind" FROM "Team" WHERE "id" = ${teamId} FOR NO KEY UPDATE`,
        )
        .pipe(Effect.flatMap((rows) => Schema.decodeUnknown(LockedTeams)(rows).pipe(Effect.orDie)));

      if (!Array.some(teams, ({ kind }) => kind === "chat")) {
        return yield* new ChatCircleNotChatError({ teamId });
      }

      const open = yield* db
        .$queryRaw(
          Prisma.sql`SELECT "id" FROM "ChatArchiveMessage" WHERE "id" = ANY(${archiveIds}::text[]) AND "materializedAt" IS NULL AND "promotedAt" IS NULL ORDER BY "id" FOR UPDATE`,
        )
        .pipe(Effect.flatMap((rows) => Schema.decodeUnknown(LockedRows)(rows).pipe(Effect.orDie)));

      if (open.length !== archiveIds.length) return yield* new ChatChunkConflict({ teamId });

      const uploaded = yield* db.chatArchiveMessageFile.findMany({
        where: { messageId: { in: linkedIds }, status: "uploaded" },
        select: { messageId: true, status: true, fileUploadId: true },
      });

      if (!Equal.equals(uploadedFileKeys(uploaded), uploadedFileKeys(plan.uploadedFiles))) {
        return yield* new ChatChunkStale({ teamId });
      }

      yield* db.teamMessageBoardPostComment.createMany({
        data: Array.map(comments, (comment) => ({
          id: comment.id,
          content: comment.content,
          postId: null,
          teamId,
          replyToMessageId: comment.replyToMessageId,
          filing: "machine" as const,
          createdAt: comment.createdAt,
          updatedAt: comment.createdAt,
          editedAt: comment.editedAt,
          authorId: comment.authorId,
          internal: false,
        })),
        skipDuplicates: true,
      });
      yield* db.circleStreamEntry.createMany({
        data: Array.map(entries, (entry) => ({
          id: entry.id,
          teamId,
          kind: "message" as const,
          messageId: entry.messageId,
          createdAt: entry.createdAt,
        })),
        skipDuplicates: true,
      });
      yield* db.teamMessageBoardPostCommentReaction
        .createMany({
          data: Array.map(reactions, (reaction) => ({
            id: reaction.id,
            commentId: reaction.commentId,
            emoji: reaction.emoji,
            actorId: reaction.actorId,
            createdAt: reaction.createdAt,
            updatedAt: reaction.createdAt,
          })),
          skipDuplicates: true,
        })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(reactions)));
      yield* db
        .$executeRaw(
          Prisma.sql`
            UPDATE "fileUploads" AS f
            SET "uploadLocation" = 'Comment'::"UploadLocation",
              "locationId" = v.comment_id,
              "teamId" = ${teamId},
              "commentId" = v.comment_id,
              "updatedAt" = (now() AT TIME ZONE 'UTC')
            FROM unnest(
              ${Array.map(uploads, ({ fileUploadId }) => fileUploadId)}::text[],
              ${Array.map(uploads, ({ commentId }) => commentId)}::text[]
            ) AS v(id, comment_id)
            WHERE f."id" = v.id
          `,
        )
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(uploads)));
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatArchiveMessage" AS m
        SET "commentId" = v.comment_id,
          "promotedAt" = CASE
            WHEN v.comment_id IS NULL THEN m."promotedAt"
            ELSE ${materializedAt}::timestamp(3)
          END,
          "materializedAt" = ${materializedAt}::timestamp(3)
        FROM unnest(
          ${archiveIds}::text[],
          ${[...Array.map(comments, ({ id }) => id), ...Array.map(duplicateArchiveIds, () => null)]}::text[]
        ) AS v(id, comment_id)
        WHERE m."id" = v.id AND m."materializedAt" IS NULL
      `);
      yield* db.chatImportFile
        .updateMany({
          where: { importId, status: "pending", sourceFileId: { in: [...plan.sourceFileIds] } },
          data: { priority: 0 },
        })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(plan.sourceFileIds)));
      yield* db.chatImport.update({
        where: { id: importId },
        data: { chatMessagesMaterialized: { increment: comments.length } },
      });

      return comments.length;
    }),
    { timeout: Duration.toMillis(CHAT_CHUNK_TRANSACTION_TIMEOUT) },
  );
});

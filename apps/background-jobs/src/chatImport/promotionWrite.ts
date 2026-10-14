import type { ThreadPromotionPlan } from "#chatImport/promotionPlan";
import { PrismaService } from "@reintersect/database";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, Equal, Option, Order, Schema } from "effect";
import { uploadedFileKeys } from "#chatImport/promotionPlan";

const PROMOTION_TRANSACTION_TIMEOUT = Duration.seconds(30);

export class SlackThreadPromotionConflict extends Schema.TaggedError<SlackThreadPromotionConflict>()(
  "SlackThreadPromotionConflict",
  { parentId: Schema.String },
) {}

export class SlackThreadPromotionStale extends Schema.TaggedError<SlackThreadPromotionStale>()(
  "SlackThreadPromotionStale",
  { parentId: Schema.String },
) {}

export const latestId = (current: string | null, candidate: string) =>
  current === null ? candidate : Order.max(Order.string)(current, candidate);

interface WriteThreadPromotionOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly plan: ThreadPromotionPlan;
  readonly promotedAt: Date;
  readonly materialize?: boolean;
}

export const writeThreadPromotion = Effect.fn("chatImport.writeThreadPromotion")(function* ({
  importId,
  teamId,
  plan,
  promotedAt,
  materialize = false,
}: WriteThreadPromotionOptions) {
  const db = yield* PrismaService;

  const { parentId, postId, postEventId, comments, uploads } = plan;
  const messageIds = [parentId, ...Array.map(comments, ({ messageId }) => messageId)];

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${teamId} FOR NO KEY UPDATE`,
      );
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ChatArchiveMessage" WHERE "id" = ANY(${messageIds}::text[]) ORDER BY "id" FOR UPDATE`,
      );

      const unpromoted = yield* db.chatArchiveMessage.count({
        where: { id: { in: messageIds }, promotedAt: null },
      });

      if (unpromoted !== messageIds.length) {
        return yield* new SlackThreadPromotionConflict({ parentId });
      }

      const uploaded = yield* db.chatArchiveMessageFile.findMany({
        where: { messageId: { in: messageIds }, status: "uploaded" },
        select: { messageId: true, status: true, fileUploadId: true },
      });

      if (!Equal.equals(uploadedFileKeys(uploaded), plan.uploadedFiles)) {
        return yield* new SlackThreadPromotionStale({ parentId });
      }

      const team = yield* db.team.findUniqueOrThrow({
        where: { id: teamId },
        select: { latestActivityId: true },
      });

      yield* db.teamMessageBoardPost.create({
        data: {
          id: postId,
          title: plan.title,
          content: plan.content,
          teamId,
          authorId: plan.authorId,
          createdAt: plan.createdAt,
          updatedAt: plan.createdAt,
          commentCount: comments.length,
          eventCount: comments.length,
        },
      });
      yield* db.teamMessageBoardEvent.create({
        data: {
          id: postEventId,
          teamId,
          postId,
          sortPath: postEventId,
          activitySortPath: plan.activitySortPath,
        },
      });
      yield* db.teamMessageBoardPostComment.createMany({
        data: Array.map(comments, (comment) => ({
          id: comment.id,
          content: comment.content,
          postId,
          teamId,
          createdAt: comment.createdAt,
          updatedAt: comment.createdAt,
          authorId: comment.authorId,
          repliesToId: comment.repliesToId,
        })),
      });
      yield* db.teamMessageBoardPostEvent.createMany({
        data: Array.map(comments, (comment) => ({
          id: comment.eventId,
          kind: "reply" as const,
          rootPostId: postId,
          parentId: comment.parentEventId,
          sortPath: comment.sortPath,
          replyId: comment.id,
        })),
      });
      yield* writeConversationSurface({
        postId,
        title: surfaceTitle({ title: plan.title, aiGeneratedTitle: null }),
        feedEventId: Option.some(postEventId),
      });
      yield* Effect.when(
        db.$executeRaw(Prisma.sql`
          UPDATE "fileUploads" AS f
          SET "uploadLocation" = v.upload_location::"UploadLocation",
            "locationId" = v.location_id,
            "teamId" = ${teamId},
            "commentId" = CASE WHEN v.upload_location = 'Comment' THEN v.location_id END,
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          FROM unnest(
            ${Array.map(uploads, ({ fileUploadId }) => fileUploadId)}::text[],
            ${Array.map(uploads, ({ uploadLocation }) => uploadLocation)}::text[],
            ${Array.map(uploads, ({ locationId }) => locationId)}::text[]
          ) AS v(id, upload_location, location_id)
          WHERE f."id" = v.id
        `),
        () => uploads.length > 0,
      );
      yield* db.$executeRaw(Prisma.sql`
        UPDATE "ChatArchiveMessage" AS m
        SET "postId" = v.post_id,
          "commentId" = v.comment_id,
          "promotedAt" = ${promotedAt}::timestamp(3),
          "materializedAt" = CASE
            WHEN ${materialize} THEN ${promotedAt}::timestamp(3)
            ELSE m."materializedAt"
          END
        FROM unnest(
          ${messageIds}::text[],
          ${[postId, ...Array.map(comments, () => null)]}::text[],
          ${[null, ...Array.map(comments, ({ id }) => id)]}::text[]
        ) AS v(id, post_id, comment_id)
        WHERE m."id" = v.id AND m."promotedAt" IS NULL
      `);
      yield* db.chatImportFile.updateMany({
        where: { importId, status: "pending", sourceFileId: { in: [...plan.sourceFileIds] } },
        data: { priority: 0 },
      });
      yield* db.team.update({
        where: { id: teamId },
        data: {
          postCount: { increment: 1 },
          eventCount: { increment: 1 },
          latestActivityId: latestId(team.latestActivityId, plan.activitySortPath),
        },
      });
    }),
    { timeout: Duration.toMillis(PROMOTION_TRANSACTION_TIMEOUT) },
  );
});

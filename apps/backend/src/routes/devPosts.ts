import { HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import { adjustTeamHeadCounters, teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { clampSortPath, createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { DevPostOperationError, DevPostsApi, DevPostTargetNotFoundError } from "#devApi";

const operationError = () =>
  new DevPostOperationError({ message: "Failed to create the development post." });

export const DevPostsApiLive = HttpApiBuilder.group(DevPostsApi, "DevPosts", (handlers) =>
  handlers.handle(
    "createPost",
    Effect.fn("devPosts.createPost")(function* ({ payload }) {
      const db = yield* PrismaService;
      const nowMs = yield* Clock.currentTimeMillis;

      const id = `dev-post-${createId().slice(0, 8)}`;

      yield* db
        .$transaction(
          Effect.gen(function* () {
            yield* db.$queryRaw(
              Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${payload.teamId} FOR UPDATE`,
            );

            const team = yield* db.team.findUnique({
              where: { id: payload.teamId },
              select: teamHeadSelect,
            });
            const teamMember = yield* db.teamMember.findFirst({
              where: {
                teamId: payload.teamId,
                memberId: payload.authorMemberId,
                disabled: false,
                member: { deactivated: false },
              },
            });

            if (team === null || teamMember === null) {
              return yield* new DevPostTargetNotFoundError({
                message: "The selected author is not active in that circle.",
              });
            }

            const eventId = clampSortPath({
              candidate: createUlid(nowMs),
              lastSortPath: teamHead(team).latestActivityId,
              nowMs,
            });
            const createdAt = new Date(decodeUlidTime(eventId));
            const title = textDocument(payload.title);

            yield* db.teamMessageBoardPost.create({
              data: {
                id,
                teamId: payload.teamId,
                authorId: payload.authorMemberId,
                title,
                content: textDocument(payload.body),
                createdAt,
                updatedAt: createdAt,
                counts: {
                  create: {
                    commentCount: 0,
                    eventCount: 0,
                    appEventCount: 0,
                    updatedAt: createdAt,
                  },
                },
              },
            });
            yield* db.teamMessageBoardEvent.create({
              data: {
                id: eventId,
                teamId: payload.teamId,
                postId: id,
                sortPath: eventId,
                activitySortPath: eventId,
              },
            });
            yield* db.teamMessageBoardActivity.create({
              data: {
                id: eventId,
                createdAt,
                teamId: payload.teamId,
                postId: id,
                actorId: payload.authorMemberId,
              },
            });
            yield* db.teamMessageBoardPostSubscriber.create({
              data: {
                id: createId(),
                postId: id,
                teamMemberId: teamMember.id,
                notificationPreference: "following",
              },
            });
            yield* adjustTeamHeadCounters({
              teamId: payload.teamId,
              postDelta: 1,
              eventDelta: 1,
              activityId: eventId,
            });
            yield* writeConversationSurface({
              postId: id,
              title: surfaceTitle({ title, aiGeneratedTitle: null }),
              feedEventId: Option.some(eventId),
              engaged: true,
            });
          }),
        )
        .pipe(
          Effect.catchTags({
            PrismaConnectionError: operationError,
            PrismaDbConstraintError: operationError,
            PrismaForeignKeyConstraintError: operationError,
            PrismaInputValidationError: operationError,
            PrismaMissingRequiredValueError: operationError,
            PrismaRecordNotFoundError: operationError,
            PrismaRelatedRecordNotFoundError: operationError,
            PrismaRelationViolationError: operationError,
            PrismaTransactionConflictError: operationError,
            PrismaUniqueConstraintError: operationError,
            PrismaValueOutOfRangeError: operationError,
            PrismaValueTooLongError: operationError,
          }),
        );

      return { id };
    }),
  ),
);

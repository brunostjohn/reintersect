import type { AppChatMessageTarget, AppendAppReplyOptions } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  bumpLatestStreamEntryId,
  recordConversationReply,
} from "@reintersect/database/circleChat/prisma";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  buildSortPath,
  clampSortPath,
  createUlid,
  decodeUlidTime,
} from "@reintersect/database/ulid";
import { Array, Clock, Effect, Option, Order, pipe } from "effect";
import { claimPendingBlock, recordAppActivity } from "./replyRows";

const streamFloor = Effect.fn("appChatMessages.streamFloor")(function* (
  target: AppChatMessageTarget,
) {
  const db = yield* PrismaService;

  yield* db.$queryRaw(Prisma.sql`SELECT "id" FROM "Team" WHERE "id" = ${target.teamId} FOR UPDATE`);

  const team = yield* db.team.findUniqueOrThrow({
    where: { id: target.teamId },
    select: { latestStreamEntryId: true, latestActivityId: true },
  });
  const tail = yield* Effect.transposeMapOption(Option.fromNullable(target.postId), (postId) =>
    db.teamMessageBoardPostEvent.findFirst({
      where: { rootPostId: postId },
      orderBy: { id: "desc" },
      select: { id: true },
    }),
  );

  return pipe(
    [
      team.latestStreamEntryId,
      team.latestActivityId,
      Option.getOrNull(Option.flatMapNullable(tail, (event) => event?.id)),
    ],
    Array.filterMap(Option.fromNullable),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.string) }),
  );
});

interface FileChatMessageOptions {
  readonly target: AppChatMessageTarget;
  readonly postId: string;
  readonly eventId: string;
  readonly commentId: string;
  readonly actorId: string;
  readonly createdAt: Date;
}

const fileChatMessage = Effect.fn("appChatMessages.file")(function* ({
  target,
  postId,
  eventId,
  commentId,
  actorId,
  createdAt,
}: FileChatMessageOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: eventId,
      kind: "reply",
      rootPostId: postId,
      parentId: null,
      sortPath: buildSortPath(null, eventId),
      replyId: commentId,
    },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: {
      commentCount: { increment: 1 },
      eventCount: { increment: 1 },
      updatedAt: createdAt,
    },
  });
  yield* recordAppActivity({
    teamId: target.teamId,
    postId,
    eventId,
    commentId,
    actorId,
    createdAt,
  }).pipe(Effect.when(() => target.countsInFeed));
  yield* recordConversationReply({
    postId,
    teamId: target.teamId,
    authorActorId: actorId,
    createdAt,
  });
});

export const appendAppChatMessage = Effect.fn("appChatMessages.append")(function* ({
  target,
  actorId,
  content,
  claimBlockId,
}: AppendAppReplyOptions<AppChatMessageTarget>) {
  const db = yield* PrismaService;

  const commentId = yield* Effect.sync(createId);
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const lastSortPath = yield* streamFloor(target);
      const eventId = clampSortPath({ candidate: createUlid(nowMs), lastSortPath, nowMs });
      const createdAt = new Date(decodeUlidTime(eventId));

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId: target.postId,
          teamId: target.teamId,
          authorId: actorId,
          content,
          filing: target.postId === null ? "pending" : "explicit",
          replyToMessageId: target.replyToMessageId,
          internal: false,
          createdAt,
          updatedAt: createdAt,
        },
      });
      yield* Effect.transposeMapOption(Option.fromNullable(target.postId), (postId) =>
        fileChatMessage({ target, postId, eventId, commentId, actorId, createdAt }),
      );
      yield* db.circleStreamEntry.create({
        data: {
          id: eventId,
          teamId: target.teamId,
          kind: "message",
          messageId: commentId,
          createdAt,
        },
      });
      yield* bumpLatestStreamEntryId({ teamId: target.teamId, entryId: eventId });
      yield* Effect.transposeMapOption(claimBlockId, (blockId) =>
        claimPendingBlock({
          blockId,
          host: { teamId: target.teamId, postId: target.postId, commentId },
        }),
      );

      return { commentId, eventId, createdAt };
    }),
  );
});

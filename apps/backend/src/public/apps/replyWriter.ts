import type { AppBoardReplyTarget, AppendAppReplyOptions, AppReplyParent } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { adjustPostCounts, teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import {
  buildSortPath,
  clampSortPath,
  createUlid,
  decodeUlidTime,
  deterministicUlid,
} from "@reintersect/database/ulid";
import { Array, Clock, Effect, Match, Option, Order, pipe } from "effect";
import { appendAppChatMessage } from "./chatMessageWriter";
import { claimPendingBlock, recordAppActivity } from "./replyRows";

const activityFloor = Effect.fn("appReplies.activityFloor")(function* (
  target: AppBoardReplyTarget,
) {
  const db = yield* PrismaService;

  const team = teamHead(
    yield* db.team.findUniqueOrThrow({ where: { id: target.teamId }, select: teamHeadSelect }),
  );
  const tail = yield* db.teamMessageBoardPostEvent.findFirst({
    where: { rootPostId: target.postId },
    orderBy: { id: "desc" },
    select: { id: true },
  });

  return pipe(
    [team.latestActivityId, tail?.id ?? null],
    Array.filterMap(Option.fromNullable),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.string) }),
  );
});

const parentEvent = Effect.fn("appReplies.parentEvent")(function* (
  postId: string,
  parent: AppReplyParent,
) {
  const db = yield* PrismaService;

  const existing = yield* db.teamMessageBoardPostEvent.findFirst({
    where: { replyId: parent.id },
    select: { id: true, sortPath: true },
  });

  if (existing !== null) return { ...existing, minted: false };

  const id = deterministicUlid(parent.createdAt.getTime(), parent.id);
  const sortPath = buildSortPath(null, id);

  yield* db.teamMessageBoardPostEvent.create({
    data: { id, kind: "reply", rootPostId: postId, parentId: null, sortPath, replyId: parent.id },
  });

  return { id, sortPath, minted: true };
});

const placeEvent = (target: AppBoardReplyTarget, eventId: string) =>
  Option.match(target.parent, {
    onNone: () =>
      Effect.succeed({ parentId: null, sortPath: buildSortPath(null, eventId), minted: false }),
    onSome: (parent) =>
      Effect.map(parentEvent(target.postId, parent), ({ id, sortPath, minted }) => ({
        parentId: id,
        sortPath: buildSortPath(sortPath, eventId),
        minted,
      })),
  });

const appendBoardReply = Effect.fn("appReplies.appendBoard")(function* ({
  target,
  actorId,
  content,
  claimBlockId,
}: AppendAppReplyOptions<AppBoardReplyTarget>) {
  const db = yield* PrismaService;

  const commentId = yield* Effect.sync(createId);
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = ${target.postId} FOR UPDATE`,
      );

      const lastSortPath = yield* activityFloor(target);
      const eventId = clampSortPath({ candidate: createUlid(nowMs), lastSortPath, nowMs });
      const createdAt = new Date(decodeUlidTime(eventId));
      const placement = yield* placeEvent(target, eventId);

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: commentId,
          postId: target.postId,
          authorId: actorId,
          content,
          repliesToId: Option.getOrNull(Option.map(target.parent, ({ id }) => id)),
          internal: Option.exists(target.parent, ({ internal }) => internal),
          createdAt,
          updatedAt: createdAt,
        },
      });
      yield* db.teamMessageBoardPostEvent.create({
        data: {
          id: eventId,
          kind: "reply",
          rootPostId: target.postId,
          parentId: placement.parentId,
          sortPath: placement.sortPath,
          replyId: commentId,
        },
      });
      yield* adjustPostCounts({
        postId: target.postId,
        commentDelta: 1,
        eventDelta: placement.minted ? 2 : 1,
        activityAt: createdAt,
      });
      yield* recordAppActivity({
        teamId: target.teamId,
        postId: target.postId,
        eventId,
        commentId,
        actorId,
        createdAt,
      }).pipe(Effect.when(() => target.countsInFeed));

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

export const appendAppReply = ({ target, ...options }: AppendAppReplyOptions) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      board: (board) => appendBoardReply({ ...options, target: board }),
      chat: (chat) => appendAppChatMessage({ ...options, target: chat }),
    }),
  );

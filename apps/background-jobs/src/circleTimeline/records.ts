import type { FeedPlacement, RecordActivityOptions, TimelineWrite } from "#circleTimeline/types";
import { type PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  CircleTimelineInvalidReplyTargetError,
  CircleTimelinePostNotFoundError,
  CircleTimelineReplyNotFoundError,
} from "#circleTimeline/errors";

export const withTransaction = <A, E, R>(effect: Effect.Effect<A, E, R>, { tx }: TimelineWrite) =>
  Effect.provideService(effect, PrismaTransactionClientService, tx);

export const countsInFeed = (post: FeedPlacement) =>
  post.appStreamId === null || post.promotedAt !== null;

export const makeTimelineRecords = (db: PrismaService) => {
  const findPost = (postId: string) =>
    db.teamMessageBoardPost
      .findUnique({
        where: { id: postId },
        select: {
          id: true,
          teamId: true,
          fromChat: true,
          appStreamId: true,
          promotedAt: true,
          updatedAt: true,
          commentCount: true,
          eventCount: true,
          appEventCount: true,
          feedEvent: { select: { id: true } },
          team: { select: { latestActivityId: true } },
        },
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTag(
          "NoSuchElementException",
          () => new CircleTimelinePostNotFoundError({ postId }),
        ),
      );

  const findReply = (commentId: string) =>
    db.teamMessageBoardPostComment
      .findUnique({
        where: { id: commentId },
        select: {
          id: true,
          postId: true,
          repliesToId: true,
          event: { select: { id: true, sortPath: true } },
        },
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTag(
          "NoSuchElementException",
          () => new CircleTimelineReplyNotFoundError({ commentId }),
        ),
      );

  const findParentEvent = Effect.fn("circleTimeline.findParentEvent")(function* (
    postId: string,
    repliesToId: string,
  ) {
    const invalid = new CircleTimelineInvalidReplyTargetError({ repliesToId });
    const parent = yield* findReply(repliesToId).pipe(
      Effect.catchTag("CircleTimelineReplyNotFoundError", () => invalid),
    );

    if (parent.postId !== postId || parent.repliesToId !== null) return yield* invalid;

    return yield* Option.match(Option.fromNullable(parent.event), {
      onNone: () => Effect.fail(invalid),
      onSome: Effect.succeed,
    });
  });

  const recordActivity = ({ eventId, teamId, postId, ...row }: RecordActivityOptions) =>
    Effect.all([
      db.teamMessageBoardActivity.create({ data: { id: eventId, teamId, postId, ...row } }),
      db.teamMessageBoardEvent.updateMany({
        where: {
          postId,
          OR: [{ activitySortPath: null }, { activitySortPath: { lt: eventId } }],
        },
        data: { activitySortPath: eventId },
      }),
      db.team.updateMany({
        where: {
          id: teamId,
          OR: [{ latestActivityId: null }, { latestActivityId: { lt: eventId } }],
        },
        data: { latestActivityId: eventId },
      }),
    ]);

  return { findPost, findReply, findParentEvent, recordActivity };
};

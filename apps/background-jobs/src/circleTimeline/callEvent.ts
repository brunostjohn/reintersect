import type { PrismaService } from "@reintersect/database";
import type { AppendCallEventOptions } from "#circleTimeline/types";
import { Effect, Option } from "effect";
import { countsInFeed, makeTimelineRecords, withTransaction } from "#circleTimeline/records";

export const makeAppendCallEvent = (db: PrismaService) => {
  const { findPost, recordActivity } = makeTimelineRecords(db);

  return Effect.fn("circleTimeline.appendCallEvent")(function* ({
    postId,
    kind,
    callMirrorId,
    actorId,
    callScheduledFor,
    eventId,
    createdAt,
  }: AppendCallEventOptions) {
    yield* Effect.annotateCurrentSpan({ "post.id": postId });

    const post = yield* findPost(postId);
    const inserted = yield* db.teamMessageBoardPostEvent.createMany({
      data: [
        {
          id: eventId,
          kind,
          rootPostId: postId,
          sortPath: eventId,
          callMirrorId,
          actorId,
          callScheduledFor,
        },
      ],
      skipDuplicates: true,
    });

    if (inserted.count === 0) return { eventId, created: false };

    yield* db.teamMessageBoardPost.update({
      where: { id: postId },
      data: { eventCount: { increment: 1 } },
    });
    yield* Effect.transposeMapOption(Option.fromNullable(actorId), (activityActorId) =>
      recordActivity({
        eventId,
        createdAt,
        teamId: post.teamId,
        postId,
        actorId: activityActorId,
      }),
    ).pipe(Effect.when(() => countsInFeed(post)));

    return { eventId, created: true };
  }, withTransaction);
};

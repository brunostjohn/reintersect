import type { AppendCallEventOptions } from "#circleTimeline/types";
import { PrismaService } from "@reintersect/database";
import { adjustPostCounts } from "@reintersect/database/turnState";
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

    yield* adjustPostCounts({ postId, commentDelta: 0, eventDelta: 1 }).pipe(
      Effect.provideService(PrismaService, db),
    );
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

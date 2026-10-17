import { PrismaService } from "@reintersect/database";
import { adjustPostCounts, postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { Array, Effect, Option, pipe, Record } from "effect";

export const removeMirroredCallEvents = Effect.fn("connect.calls.removeMirroredEvents")(function* (
  callMirrorIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(callMirrorIds)) return 0;

  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: { callMirrorId: { in: [...callMirrorIds] } },
    select: { id: true, rootPostId: true },
  });
  const eventIds = Array.map(events, ({ id }) => id);

  if (!Array.isNonEmptyArray(eventIds)) return 0;

  const removedByPost = pipe(
    Array.groupBy(events, ({ rootPostId }) => rootPostId),
    Record.map((removed) => removed.length),
  );
  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Record.keys(removedByPost) } },
    select: { ...postCountsSelect, id: true },
  });

  yield* db.teamMessageBoardActivity.deleteMany({ where: { id: { in: eventIds } } });
  yield* db.teamMessageBoardPostEvent.deleteMany({ where: { id: { in: eventIds } } });
  yield* Effect.forEach(
    posts,
    (post) =>
      adjustPostCounts({
        postId: post.id,
        commentDelta: 0,
        eventDelta: -Option.getOrElse(Record.get(removedByPost, post.id), () => 0),
        activityAt: postCounts(post).updatedAt,
      }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({ "connect.calls.removedEvents": eventIds.length });

  return eventIds.length;
});

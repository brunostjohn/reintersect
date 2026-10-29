import { Clock, Effect } from "effect";
import { tryRedis } from "#lib/notifications/redis";

export const storyCollabViewsPresenceKey = (storyId: string) =>
  `reintersect::collab::views::${storyId}`;

export const storyHasLiveViewer = Effect.fn("stories.thread.storyHasLiveViewer")(
  function* (storyId: string) {
    const now = yield* Clock.currentTimeMillis;

    const live = yield* tryRedis((redis) =>
      redis.zcount(storyCollabViewsPresenceKey(storyId), `(${now}`, "+inf"),
    );

    yield* Effect.annotateCurrentSpan({ "story.id": storyId, "stories.thread.live_rooms": live });

    return live > 0;
  },
  Effect.catchTag("RedisError", () =>
    Effect.as(Effect.logWarning("Couldn't check who has a story open; notifying as usual"), false),
  ),
);

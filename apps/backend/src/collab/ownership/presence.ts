import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { STORY_COLLAB_PRESENCE_EXPIRY } from "#collab/config";

const PRESENCE_SEPARATOR = "|";

const PRESENCE_EXPIRY_MILLIS = Duration.toMillis(STORY_COLLAB_PRESENCE_EXPIRY);

const PRESENCE_KEY_TTL_MILLIS = PRESENCE_EXPIRY_MILLIS * 2;

const RELEASE_PRESENCE_SCRIPT = `
redis.call("ZREM", KEYS[1], ARGV[1])
local suffix = ARGV[2]
for _, member in ipairs(redis.call("ZRANGEBYSCORE", KEYS[1], "(" .. ARGV[4], "+inf")) do
  if string.sub(member, -#suffix) == suffix then return 0 end
end
redis.call("ZREM", KEYS[2], ARGV[3])
return 1
`;

export const storyViewsPresenceKey = (storyId: string) => `reintersect::collab::views::${storyId}`;

export const storyReplicasPresenceKey = (storyId: string) =>
  `reintersect::collab::replicas::${storyId}`;

interface PresenceMember {
  readonly room: string;
  readonly replicaKey: string;
}

const presenceMember = ({ room, replicaKey }: PresenceMember) =>
  `${room}${PRESENCE_SEPARATOR}${replicaKey}`;

const roomOfPresenceMember = (member: string) =>
  pipe(
    Option.some(member.indexOf(PRESENCE_SEPARATOR)),
    Option.filter((index) => index > 0),
    Option.map((index) => member.slice(0, index)),
  );

const presenceCommand = <A>(message: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message, originalError: Option.some(error) }),
      }),
  });

export interface StoryPresenceHeartbeatOptions {
  readonly storyId: string;
  readonly replicaKey: string;
  readonly rooms: ReadonlyArray<string>;
}

export interface StoryPresenceReleaseOptions {
  readonly storyId: string;
  readonly replicaKey: string;
  readonly room: string;
}

export class StoryPresence extends Effect.Service<StoryPresence>()(
  "@reintersect/backend/collab/StoryPresence",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const connection = redis.getConnection;

      const liveMembers = Effect.fn("StoryPresence.liveMembers")(function* (key: string) {
        const now = yield* Clock.currentTimeMillis;

        yield* presenceCommand("Failed to prune expired story presence.", () =>
          connection.zremrangebyscore(key, "-inf", now),
        );

        return yield* presenceCommand("Failed to read story presence.", () =>
          connection.zrange(key, 0, -1),
        );
      });

      return {
        heartbeat: Effect.fn("StoryPresence.heartbeat")(function* ({
          storyId,
          replicaKey,
          rooms,
        }: StoryPresenceHeartbeatOptions) {
          yield* Effect.annotateCurrentSpan({ storyId, replicaKey, rooms: rooms.length });

          if (!Array.isNonEmptyReadonlyArray(rooms)) return;

          const now = yield* Clock.currentTimeMillis;
          const expiresAt = now + PRESENCE_EXPIRY_MILLIS;
          const viewsKey = storyViewsPresenceKey(storyId);
          const replicasKey = storyReplicasPresenceKey(storyId);
          const scoredMembers = pipe(
            rooms,
            Array.flatMap((room) => [expiresAt, presenceMember({ room, replicaKey })]),
          );

          yield* presenceCommand("Failed to write story presence.", () =>
            connection
              .multi()
              .zadd(viewsKey, ...scoredMembers)
              .pexpire(viewsKey, PRESENCE_KEY_TTL_MILLIS)
              .zadd(replicasKey, expiresAt, replicaKey)
              .pexpire(replicasKey, PRESENCE_KEY_TTL_MILLIS)
              .exec(),
          );
        }),
        activeRooms: Effect.fn("StoryPresence.activeRooms")(function* (storyId: string) {
          yield* Effect.annotateCurrentSpan({ storyId });

          const members = yield* liveMembers(storyViewsPresenceKey(storyId));

          return pipe(members, Array.filterMap(roomOfPresenceMember), Array.dedupe);
        }),
        connectedReplicas: Effect.fn("StoryPresence.connectedReplicas")(function* (
          storyId: string,
        ) {
          yield* Effect.annotateCurrentSpan({ storyId });

          return yield* liveMembers(storyReplicasPresenceKey(storyId));
        }),
        release: Effect.fn("StoryPresence.release")(function* ({
          storyId,
          replicaKey,
          room,
        }: StoryPresenceReleaseOptions) {
          yield* Effect.annotateCurrentSpan({ storyId, replicaKey });

          const now = yield* Clock.currentTimeMillis;

          yield* presenceCommand("Failed to release story presence.", () =>
            connection.eval(
              RELEASE_PRESENCE_SCRIPT,
              2,
              storyViewsPresenceKey(storyId),
              storyReplicasPresenceKey(storyId),
              presenceMember({ room, replicaKey }),
              `${PRESENCE_SEPARATOR}${replicaKey}`,
              replicaKey,
              now,
            ),
          );
        }),
      };
    }),
  },
) {}

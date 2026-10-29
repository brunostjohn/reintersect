import type { PoolGrowthOptions, RejudgeOptions, StoryRoomOptions } from "./types.ts";
import { Array, Duration, Effect } from "effect";
import { tryRedis } from "#lib/notifications/redis";

export const STORY_POOL_DETECTION_THRESHOLD = 3;

const STORY_ROOM_STATE_TTL = Duration.days(7);

const roomKeyOf = ({ organizationId, roomKey }: StoryRoomOptions) =>
  `reintersect::stories::{${organizationId}:${roomKey}}`;

const poolGrowthKey = (room: StoryRoomOptions) => `${roomKeyOf(room)}::pool-growth`;

const rejudgeKey = (room: StoryRoomOptions) => `${roomKeyOf(room)}::rejudge`;

export const addPoolGrowth = Effect.fn("stories.pool.addGrowth")(function* ({
  count,
  ...room
}: PoolGrowthOptions) {
  const key = poolGrowthKey(room);

  return yield* tryRedis(async (redis) => {
    const total = await redis.incrby(key, count);

    await redis.pexpire(key, Duration.toMillis(STORY_ROOM_STATE_TTL));

    return total;
  });
});

export const resetPoolGrowth = Effect.fn("stories.pool.reset")(function* (room: StoryRoomOptions) {
  yield* tryRedis(async (redis) => await redis.del(poolGrowthKey(room)));
});

export const addRejudge = Effect.fn("stories.pool.addRejudge")(function* ({
  unitKeys,
  ...room
}: RejudgeOptions) {
  const key = rejudgeKey(room);

  if (!Array.isNonEmptyReadonlyArray(unitKeys)) return;

  yield* tryRedis(async (redis) => {
    await redis.sadd(key, ...unitKeys);
    await redis.pexpire(key, Duration.toMillis(STORY_ROOM_STATE_TTL));
  });
});

export const readRejudge = Effect.fn("stories.pool.readRejudge")(function* (
  room: StoryRoomOptions,
) {
  return yield* tryRedis(async (redis) => await redis.smembers(rejudgeKey(room)));
});

export const clearRejudge = Effect.fn("stories.pool.clearRejudge")(function* ({
  unitKeys,
  ...room
}: RejudgeOptions) {
  if (!Array.isNonEmptyReadonlyArray(unitKeys)) return;

  yield* tryRedis(async (redis) => await redis.srem(rejudgeKey(room), ...unitKeys));
});

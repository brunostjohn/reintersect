import { RedisClientService } from "@reintersect/effect/services/redis";
import { getStateV2 } from "bullmq/dist/esm/scripts/getStateV2-8.js";
import { removeJob } from "bullmq/dist/esm/scripts/removeJob-2.js";
import { Array, Effect, Option, Schema, Stream } from "effect";

const REMOVE_UNINDEXED = `#!lua flags=allow-oom
local function jobState(KEYS, ARGV)
  ${getStateV2.content}
end
local function remove(KEYS, ARGV)
  ${removeJob.content}
end
local prefix, cutoff = ARGV[1], tonumber(ARGV[2])
local states = {prefix..'completed', prefix..'failed', prefix..'delayed', prefix..'active',
                prefix..'wait', prefix..'paused', prefix..'waiting-children', prefix..'prioritized'}
local removed = 0
for _, key in ipairs(KEYS) do
  if redis.call('TYPE', key).ok == 'hash' then
    local finished = tonumber(redis.call('HGET', key, 'finishedOn'))
    if finished and finished > 0 and finished <= cutoff and redis.call('HEXISTS', key, 'opts') == 1
       and redis.call('HEXISTS', key, 'name') == 1 and redis.call('HEXISTS', key, 'data') == 1
       and (redis.call('HEXISTS', key, 'failedReason') == 1 or redis.call('HEXISTS', key, 'returnvalue') == 1) then
      local id = string.sub(key, #prefix + 1)
      if jobState(states, {id}) == 'unknown' then
        local result = remove({key, prefix..'repeat'}, {id, '0', prefix})
        if result == 1 then removed = removed + 1 end
      end
    end
  end
end
return removed`;

export const cleanUnindexedJobs = Effect.fn("jobs.cleanUnindexed")(function* (cutoff: number) {
  const { getConnection: connection } = yield* RedisClientService;

  const pages = Stream.paginateEffect("0", (cursor) =>
    Effect.tryPromise(() =>
      connection.scan(cursor, "MATCH", "bull:*:*", "COUNT", 500, "TYPE", "hash"),
    ).pipe(
      Effect.map(
        ([next, keys]) => [keys, Option.liftPredicate(next, (value) => value !== "0")] as const,
      ),
    ),
  );

  const removed = yield* pages.pipe(
    Stream.runFoldEffect(0, (total, keys) =>
      Effect.gen(function* () {
        const jobs = keys.filter((key) => /^bull:[^:]+:(?:[^:]+|repeat:[^:]+:\d+)$/.test(key));
        const byQueue = Array.groupBy(jobs, (key) =>
          key.slice(0, key.indexOf(":", "bull:".length) + 1),
        );
        const counts = yield* Effect.forEach(Object.entries(byQueue), ([prefix, jobKeys]) =>
          Effect.forEach(Array.chunksOf(jobKeys, 25), (batch) =>
            Effect.tryPromise(() =>
              connection.eval(REMOVE_UNINDEXED, batch.length, ...batch, prefix, cutoff),
            ).pipe(Effect.flatMap(Schema.decodeUnknown(Schema.Number))),
          ),
        );
        return total + Array.flatten(counts).reduce((sum, count) => sum + count, 0);
      }),
    ),
  );
  yield* Effect.logInfo("Cleaned unindexed finished BullMQ jobs", { removed });
});

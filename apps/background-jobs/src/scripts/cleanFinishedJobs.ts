import { BunRuntime } from "@effect/platform-bun";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { cleanJobsInSet } from "bullmq/dist/esm/scripts/cleanJobsInSet-3.js";
import { Array, Chunk, Clock, Effect, Option, Schema, Stream } from "effect";
import { cleanUnindexedJobs } from "./cleanUnindexedJobs";

const BATCH_SIZE = 100;

const CLEAN_FINISHED_BATCH = `#!lua flags=allow-oom\n${cleanJobsInSet.content}`;

export const cleanFinishedJobs = Effect.fn("jobs.cleanFinished")(function* (
  minimumAgeHours: number,
) {
  const { getConnection: connection } = yield* RedisClientService;

  const cutoff = (yield* Clock.currentTimeMillis) - minimumAgeHours * 3_600_000;

  yield* Effect.forEach(["completed", "failed"] as const, (state) =>
    Effect.gen(function* () {
      const keys = yield* Stream.paginateChunkEffect("0", (cursor) =>
        Effect.tryPromise(() =>
          connection.scan(cursor, "MATCH", `bull:*:${state}`, "COUNT", 500, "TYPE", "zset"),
        ).pipe(
          Effect.map(
            ([next, page]) =>
              [Chunk.fromIterable(page), Option.liftPredicate(next, (c) => c !== "0")] as const,
          ),
        ),
      ).pipe(Stream.runCollect);

      const queues = Array.dedupe(
        Chunk.map(keys, (key) => key.slice("bull:".length, -(state.length + 1))),
      ).filter((name) => name.length > 0 && !name.includes(":"));

      yield* Effect.forEach(queues, (name) =>
        Effect.gen(function* () {
          const eligible = yield* Effect.tryPromise(() =>
            connection.zcount(`bull:${name}:${state}`, 0, cutoff),
          );
          if (eligible === 0) return;

          const prefix = `bull:${name}:`;
          const removed = yield* Stream.repeatEffect(
            Effect.gen(function* () {
              const batch = yield* Effect.tryPromise(() =>
                connection.eval(
                  CLEAN_FINISHED_BATCH,
                  cleanJobsInSet.keys,
                  `${prefix}${state}`,
                  `${prefix}events`,
                  `${prefix}repeat`,
                  prefix,
                  cutoff,
                  BATCH_SIZE,
                  state,
                ),
              );
              const ids = yield* Schema.decodeUnknown(Schema.Array(Schema.String))(batch);
              if (ids.length === BATCH_SIZE) yield* Effect.sleep("50 millis");
              return ids.length;
            }),
          ).pipe(
            Stream.takeUntil((count) => count < BATCH_SIZE),
            Stream.runSum,
          );

          yield* Effect.logInfo("Cleaned BullMQ jobs", { queue: name, state, removed });
        }),
      );
    }),
  );

  yield* cleanUnindexedJobs(cutoff);
});

if (import.meta.main) {
  const hours = Schema.NumberFromString.pipe(Schema.finite(), Schema.nonNegative());
  Schema.decodeUnknown(Schema.Tuple(hours))(process.argv.slice(2)).pipe(
    Effect.flatMap(([minimumAgeHours]) => cleanFinishedJobs(minimumAgeHours)),
    Effect.provide(RedisClientService.Default),
    BunRuntime.runMain,
  );
}

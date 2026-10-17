import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect, Schedule } from "effect";

export const GENERATION_HEARTBEAT_INTERVAL = Duration.seconds(10);
export const GENERATION_HEARTBEAT_TTL = Duration.seconds(30);

const HEARTBEAT_CLEANUP_TIMEOUT = Duration.seconds(2);

export interface GenerationHeartbeatOptions {
  readonly chatId: string;
  readonly streamId: string;
}

export const generationHeartbeatKey = ({ chatId, streamId }: GenerationHeartbeatOptions) =>
  `generation:heartbeat:${chatId}:${streamId}`;

const writeGenerationHeartbeat = Effect.fn("ai.generationHeartbeat.write")(function* (
  options: GenerationHeartbeatOptions,
) {
  const redis = yield* RedisClientService;

  const beatAt = yield* Clock.currentTimeMillis;

  yield* redis.set(generationHeartbeatKey(options), String(beatAt), {
    expire: GENERATION_HEARTBEAT_TTL,
  });
});

export const clearGenerationHeartbeat = Effect.fn("ai.generationHeartbeat.clear")(function* (
  options: GenerationHeartbeatOptions,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(generationHeartbeatKey(options));
});

export const isGenerationAlive = Effect.fn("ai.generationHeartbeat.isAlive")(function* (
  options: GenerationHeartbeatOptions,
) {
  const redis = yield* RedisClientService;

  return yield* redis.has(generationHeartbeatKey(options));
});

export const trackGenerationHeartbeat = Effect.fn("ai.trackGenerationHeartbeat")(function* (
  options: GenerationHeartbeatOptions,
) {
  yield* writeGenerationHeartbeat(options);

  yield* Effect.addFinalizer(() =>
    clearGenerationHeartbeat(options).pipe(
      Effect.timeout(HEARTBEAT_CLEANUP_TIMEOUT),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to clear the generation heartbeat", cause).pipe(
          Effect.annotateLogs({ chatId: options.chatId, streamId: options.streamId }),
        ),
      ),
    ),
  );

  yield* writeGenerationHeartbeat(options).pipe(
    Effect.delay(GENERATION_HEARTBEAT_INTERVAL),
    Effect.catchAll((error) =>
      Effect.logWarning("Failed to refresh the generation heartbeat", error).pipe(
        Effect.annotateLogs({ chatId: options.chatId, streamId: options.streamId }),
      ),
    ),
    Effect.repeat(Schedule.forever),
    Effect.forkScoped,
  );
});

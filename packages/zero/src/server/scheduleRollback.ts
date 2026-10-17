import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect } from "effect";

export interface ScheduleRollbackOptions {
  readonly conversationId: string;
  readonly unlockId: string;
}

export const withScheduleRollback = <A, E, R>(
  schedule: Effect.Effect<A, E, R>,
  { conversationId, unlockId }: ScheduleRollbackOptions,
) =>
  schedule.pipe(
    Effect.catchAll((error) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        yield* Effect.logError("Failed to schedule the run-generation job", error);
        yield* db.memberAgentConversation.updateMany({
          where: { id: conversationId, ongoingStreamId: null },
          data: { generationRequestedAt: null, hasError: true },
        });
        yield* redis.synchronizedMutex(conversationId, { unlockId }).unlock.pipe(Effect.ignore);
      }),
    ),
  );

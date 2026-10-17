import type { PrismaService } from "@reintersect/database";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { Effect } from "effect";
import { Context } from "effect";

export interface QueuedMessageSchedulingService {
  readonly scheduleQueueDrain: (
    conversationId: string,
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService>;
}

export class QueuedMessageScheduling extends Context.Tag(
  "@reintersect/background-jobs/QueuedMessageScheduling",
)<QueuedMessageScheduling, QueuedMessageSchedulingService>() {}

import type { PrismaService } from "@reintersect/database";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Duration } from "effect";

export const QUEUE_DRAIN_SAFETY_DELAY = Duration.seconds(5);

export interface ScheduleQueueDrainSafetyNetOptions {
  readonly conversationId: string;
  readonly idempotencyKey: string;
}

export interface QueuedMessageSchedulingService {
  readonly scheduleQueueDrain: (
    conversationId: string,
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService>;
  readonly scheduleQueueDrainSafetyNet: (
    options: ScheduleQueueDrainSafetyNetOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class QueuedMessageScheduling extends Context.Tag(
  "@reintersect/background-jobs/QueuedMessageScheduling",
)<QueuedMessageScheduling, QueuedMessageSchedulingService>() {}

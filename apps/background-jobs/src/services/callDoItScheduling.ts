import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export const RELAY_CALL_DO_IT_JOB_ID = "relay-call-do-it";

export const RELAY_CALL_DO_IT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const relayCallDoItDeduplicationId = (assistantMessageId: string) =>
  `relay-call-do-it:${assistantMessageId}`;

export interface CallDoItRelayTarget {
  readonly conversationId: string;
  readonly assistantMessageId: string;
}

export interface CallDoItSchedulingService {
  readonly scheduleRelay: (
    target: CallDoItRelayTarget,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CallDoItScheduling extends Context.Tag(
  "@reintersect/background-jobs/CallDoItScheduling",
)<CallDoItScheduling, CallDoItSchedulingService>() {}

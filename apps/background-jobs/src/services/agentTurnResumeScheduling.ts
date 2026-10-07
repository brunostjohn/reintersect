import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect, Schema } from "effect";

export const LimitedAgentTurnResumePayload = Schema.Struct({
  conversationId: Schema.String,
  memberId: Schema.String,
  assistantMessageId: Schema.String,
  failedStreamId: Schema.String,
});

export type LimitedAgentTurnResumePayload = Schema.Schema.Type<
  typeof LimitedAgentTurnResumePayload
>;

export interface ScheduleAgentTurnResumeOptions extends LimitedAgentTurnResumePayload {
  readonly resumeAt: number;
}

const RESUME_ATTEMPTS = 3;
const RESUME_BACKOFF = { type: "exponential", delay: 30_000, jitter: 0.2 } as const;

export interface LimitedTurnResumeJobOptions extends ScheduleAgentTurnResumeOptions {
  readonly now: number;
}

export const limitedTurnResumeJob = ({
  resumeAt,
  now,
  ...payload
}: LimitedTurnResumeJobOptions) => ({
  payload,
  idempotencyKey: `${payload.conversationId}-${payload.failedStreamId}`,
  delay: Math.max(0, resumeAt - now),
  attempts: RESUME_ATTEMPTS,
  backoff: RESUME_BACKOFF,
});

export interface AgentTurnResumeSchedulingService {
  readonly scheduleResume: (
    options: ScheduleAgentTurnResumeOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class AgentTurnResumeScheduling extends Context.Tag(
  "@reintersect/background-jobs/AgentTurnResumeScheduling",
)<AgentTurnResumeScheduling, AgentTurnResumeSchedulingService>() {}

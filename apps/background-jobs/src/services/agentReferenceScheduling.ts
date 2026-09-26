import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export const BIND_AGENT_MESSAGE_REFERENCES_JOB_ID = "bind-agent-message-references";

export const BIND_AGENT_MESSAGE_REFERENCES_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const bindAgentReferencesDeduplicationId = (assistantMessageId: string) =>
  `bind-agent-refs:${assistantMessageId}`;

export interface AgentMessageReferencesTarget {
  readonly conversationId: string;
  readonly assistantMessageId: string;
}

export interface AgentReferenceSchedulerService {
  readonly scheduleBinding: (
    target: AgentMessageReferencesTarget,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class AgentReferenceScheduler extends Context.Tag(
  "@reintersect/background-jobs/AgentReferenceScheduler",
)<AgentReferenceScheduler, AgentReferenceSchedulerService>() {}

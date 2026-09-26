import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  type AgentMessageReferencesTarget,
  AgentReferenceScheduler,
  BIND_AGENT_MESSAGE_REFERENCES_JOB_ID,
  BIND_AGENT_MESSAGE_REFERENCES_JOB_OPTIONS,
  bindAgentReferencesDeduplicationId,
} from "./agentReferenceScheduling";

export const AgentReferenceSchedulerLive = Layer.effect(
  AgentReferenceScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleBinding: Effect.fn("agentReferences.scheduleBinding")(function* (
        payload: AgentMessageReferencesTarget,
      ) {
        yield* schedule(BIND_AGENT_MESSAGE_REFERENCES_JOB_ID, {
          payload,
          ...BIND_AGENT_MESSAGE_REFERENCES_JOB_OPTIONS,
          deduplication: { id: bindAgentReferencesDeduplicationId(payload.assistantMessageId) },
        });
      }),
    };
  }),
);

import { Clock, Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  AgentTurnResumeScheduling,
  limitedTurnResumeJob,
  type ScheduleAgentTurnResumeOptions,
} from "./agentTurnResumeScheduling";

export const AgentTurnResumeSchedulerLive = Layer.effect(
  AgentTurnResumeScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleResume: Effect.fn("agentTurnResume.schedule")(function* (
        options: ScheduleAgentTurnResumeOptions,
      ) {
        const job = limitedTurnResumeJob({ ...options, now: yield* Clock.currentTimeMillis });

        yield* Effect.annotateCurrentSpan({
          "gen_ai.conversation.id": options.conversationId,
          "agent_turn_resume.delay_ms": job.delay,
        });
        yield* schedule("resume-limited-agent-turn", job);
      }),
    };
  }),
);

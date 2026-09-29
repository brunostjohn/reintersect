import { Effect, Layer } from "effect";
import { runCircleAgentCheckBack } from "#circleAgent/checkBack";
import {
  CIRCLE_AGENT_CHECK_BACK_JOB_ID,
  CircleAgentCheckBackPayload,
} from "#circleAgent/checkBackTypes";
import { CircleAgentWritesLive } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { createJob } from "#lib/jobs/index";

const CircleAgentCheckBackLive = Layer.mergeAll(CircleAgentWritesLive, CircleAgentTurnStepsLive);

export const CircleAgentCheckBack = createJob({
  id: CIRCLE_AGENT_CHECK_BACK_JOB_ID,
  payload: CircleAgentCheckBackPayload,
  run: Effect.fn("jobs.circleAgentCheckBack")((payload) =>
    runCircleAgentCheckBack(payload).pipe(Effect.provide(CircleAgentCheckBackLive)),
  ),
});

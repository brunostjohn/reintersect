import { Effect, Layer } from "effect";
import { runCircleAgentCheckBack } from "#circleAgent/checkBack";
import { CircleAgentWritesLive } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { CircleAgentCheckBackDefinition } from "#jobDefinitions/circleAgentCheckBack";
import { implementJob } from "#lib/jobs/index";

const CircleAgentCheckBackLive = Layer.mergeAll(CircleAgentWritesLive, CircleAgentTurnStepsLive);

export const CircleAgentCheckBack = implementJob(CircleAgentCheckBackDefinition, {
  run: Effect.fn("jobs.circleAgentCheckBack")((payload) =>
    runCircleAgentCheckBack(payload).pipe(Effect.provide(CircleAgentCheckBackLive)),
  ),
});

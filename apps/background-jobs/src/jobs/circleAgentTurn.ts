import { Effect, Layer } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { runCircleAgentTurn } from "#circleAgent/turn";
import { CircleAgentWritesLive } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { CircleAgentTurnDefinition } from "#jobDefinitions/circleAgentTurn";
import { implementJob } from "#lib/jobs/index";

const CircleAgentTurnLive = Layer.mergeAll(CircleAgentWritesLive, CircleAgentTurnStepsLive);

export const CircleAgentTurn = implementJob(CircleAgentTurnDefinition, {
  run: Effect.fn("jobs.circleAgentTurn")((payload) =>
    runCircleAgentTurn(payload).pipe(
      Effect.provide(CircleAgentTurnLive),
      withDiscordContentPrivacy([payload.postId]),
    ),
  ),
});

import { Effect, Layer } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { runCircleAgentTurn } from "#circleAgent/turn";
import { CircleAgentWritesLive } from "#circleAgent/turnOutcomeTypes";
import { CircleAgentTurnPayload } from "#circleAgent/turnRunTypes";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { createJob } from "#lib/jobs/index";

const CircleAgentTurnLive = Layer.mergeAll(CircleAgentWritesLive, CircleAgentTurnStepsLive);

export const CircleAgentTurn = createJob({
  id: "circle-agent-turn",
  payload: CircleAgentTurnPayload,
  run: Effect.fn("jobs.circleAgentTurn")((payload) =>
    runCircleAgentTurn(payload).pipe(
      Effect.provide(CircleAgentTurnLive),
      withDiscordContentPrivacy([payload.postId]),
    ),
  ),
});

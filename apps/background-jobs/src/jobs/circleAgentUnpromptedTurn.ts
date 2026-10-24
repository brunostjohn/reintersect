import { Effect, Layer } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { CircleAgentTurnStepsLive } from "#circleAgent/turnSteps";
import { anchorPostIds } from "#circleAgent/unpromptedState";
import { CircleAgentUnpromptedStepsLive } from "#circleAgent/unpromptedSteps";
import {
  failCircleAgentUnpromptedTurn,
  runCircleAgentUnpromptedTurn,
} from "#circleAgent/unpromptedTurn";
import { CircleAgentUnpromptedTurnDefinition } from "#jobDefinitions/circleAgentUnpromptedTurn";
import { implementJob } from "#lib/jobs/index";

const CircleAgentUnpromptedTurnLive = Layer.mergeAll(
  CircleAgentTurnStepsLive,
  CircleAgentUnpromptedStepsLive,
);

export const CircleAgentUnpromptedTurn = implementJob(CircleAgentUnpromptedTurnDefinition, {
  run: Effect.fn("jobs.circleAgentUnpromptedTurn")((payload) =>
    runCircleAgentUnpromptedTurn(payload).pipe(
      Effect.asVoid,
      Effect.provide(CircleAgentUnpromptedTurnLive),
      withDiscordContentPrivacy(anchorPostIds(payload.anchor)),
    ),
  ),
  onFinalFailure: failCircleAgentUnpromptedTurn,
});

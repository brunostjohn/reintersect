import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentUIMessage } from "#exports/ai/index";
import { Duration, Effect, Schema } from "effect";
import { internalCard, writeFailedTurnCard } from "./harnessTurnFailure";

export const HARNESS_TURN_CAP = Duration.hours(4);

const TURN_CAP_REACHED = "The agent was still working after four hours, so the turn was stopped.";

export class HarnessTurnTimedOutError extends Schema.TaggedError<HarnessTurnTimedOutError>()(
  "HarnessTurnTimedOutError",
  { message: Schema.String },
) {}

export interface CapHarnessTurnOptions {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly agent: HarnessKind;
}

export const capHarnessTurn =
  ({ writer, agent }: CapHarnessTurnOptions) =>
  <R>(turn: Effect.Effect<AgentStreamEnd, never, R>) =>
    turn.pipe(
      Effect.timeoutFail({
        duration: HARNESS_TURN_CAP,
        onTimeout: () => new HarnessTurnTimedOutError({ message: TURN_CAP_REACHED }),
      }),
      Effect.catchTag("HarnessTurnTimedOutError", (error) =>
        Effect.logWarning("The agent turn reached its time cap", { message: error.message }).pipe(
          Effect.zipRight(writeFailedTurnCard(writer, internalCard({ agent, reason: "time-cap" }))),
        ),
      ),
    );

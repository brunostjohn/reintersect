import { Effect, Schema } from "effect";
import { failDmAgentTurn, runDmAgentTurn } from "#dmExtras/agent/turn";
import { DM_AGENT_TURN_JOB } from "#dmExtras/constants";
import { createJob } from "#lib/jobs/index";

export const DmAgentTurn = createJob({
  id: DM_AGENT_TURN_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  run: Effect.fn("DmAgentTurnJob.run")(function* ({ messageId }) {
    yield* runDmAgentTurn(messageId);
  }),
  onFinalFailure: ({ messageId }) => failDmAgentTurn(messageId),
});

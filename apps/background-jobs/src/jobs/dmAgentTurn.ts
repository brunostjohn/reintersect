import { Effect } from "effect";
import { failDmAgentTurn, runDmAgentTurn } from "#dmExtras/agent/turn";
import { DmAgentTurnDefinition } from "#jobDefinitions/dmAgentTurn";
import { implementJob } from "#lib/jobs/index";

export const DmAgentTurn = implementJob(DmAgentTurnDefinition, {
  run: Effect.fn("DmAgentTurnJob.run")(function* ({ messageId }) {
    yield* runDmAgentTurn(messageId);
  }),
  onFinalFailure: ({ messageId }) => failDmAgentTurn(messageId),
});

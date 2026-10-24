import { failDmAgentVideoWait, runDmAgentVideoWait } from "#dmExtras/agent/videoWait";
import { DmAgentVideoWaitDefinition } from "#jobDefinitions/dmAgentVideoWait";
import { implementJob } from "#lib/jobs/index";

export const DmAgentVideoWait = implementJob(DmAgentVideoWaitDefinition, {
  run: runDmAgentVideoWait,
  onFinalFailure: failDmAgentVideoWait,
});

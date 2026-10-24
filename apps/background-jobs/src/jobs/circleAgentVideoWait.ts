import { runCircleAgentVideoWait } from "#circleAgent/videoWait";
import { CircleAgentVideoWaitDefinition } from "#jobDefinitions/circleAgentVideoWait";
import { implementJob } from "#lib/jobs/index";

export const CircleAgentVideoWait = implementJob(CircleAgentVideoWaitDefinition, {
  run: runCircleAgentVideoWait,
});

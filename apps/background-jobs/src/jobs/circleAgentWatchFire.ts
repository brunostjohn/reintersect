import { fireCircleAgentWatch } from "#circleAgent/watches/fire";
import { CircleAgentWatchFireDefinition } from "#jobDefinitions/circleAgentWatchFire";
import { implementJob } from "#lib/jobs/index";

export const CircleAgentWatchFire = implementJob(CircleAgentWatchFireDefinition, {
  run: fireCircleAgentWatch,
});

import { runStructuringSweep } from "#circleChat/jobs/sweep";
import { SweepChatStructuringDefinition } from "#jobDefinitions/sweepChatStructuring";
import { implementJob } from "#lib/jobs/index";

export const SweepChatStructuring = implementJob(SweepChatStructuringDefinition, {
  run: () => runStructuringSweep,
});

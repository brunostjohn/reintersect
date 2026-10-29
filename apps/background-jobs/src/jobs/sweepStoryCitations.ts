import { SweepStoryCitationsDefinition } from "#jobDefinitions/sweepStoryCitations";
import { implementJob } from "#lib/jobs/index";
import { sweepCitationOrphans } from "#stories/purge/orphans";

export const SweepStoryCitations = implementJob(SweepStoryCitationsDefinition, {
  run: () => sweepCitationOrphans,
});

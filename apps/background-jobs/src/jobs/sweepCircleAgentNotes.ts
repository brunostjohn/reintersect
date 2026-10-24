import { sweepCircleAgentNotes } from "#circleAgent/notepad/sweep";
import { SweepCircleAgentNotesDefinition } from "#jobDefinitions/sweepCircleAgentNotes";
import { implementJob } from "#lib/jobs/index";

export const SweepCircleAgentNotes = implementJob(SweepCircleAgentNotesDefinition, {
  run: () => sweepCircleAgentNotes,
});

import { flushActivitySummary } from "#activity/summary/window";
import { GenerateActivitySummaryDefinition } from "#jobDefinitions/generateActivitySummary";
import { implementJob } from "#lib/jobs/index";

export const GenerateActivitySummary = implementJob(GenerateActivitySummaryDefinition, {
  run: flushActivitySummary,
});

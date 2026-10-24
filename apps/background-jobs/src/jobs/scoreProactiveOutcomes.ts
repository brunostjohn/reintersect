import { scoreProactiveOutcomes } from "#circleChat/proactive/outcomes";
import { ScoreProactiveOutcomesDefinition } from "#jobDefinitions/scoreProactiveOutcomes";
import { implementJob } from "#lib/jobs/index";

export const ScoreProactiveOutcomes = implementJob(ScoreProactiveOutcomesDefinition, {
  run: () => scoreProactiveOutcomes,
});

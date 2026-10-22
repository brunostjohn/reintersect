import { Effect } from "effect";
import { generateHomeBrief, settleBriefWithTemplates } from "#home/generateBrief";
import { GenerateHomeBriefDefinition } from "#jobDefinitions/generateHomeBrief";
import { implementJob } from "#lib/jobs/index";

export const GenerateHomeBrief = implementJob(GenerateHomeBriefDefinition, {
  run: Effect.fn("GenerateHomeBriefJob.run")(function* (payload) {
    yield* generateHomeBrief(payload);
  }),
  onFinalFailure: (payload) => settleBriefWithTemplates(payload),
});

import { Effect, Schema } from "effect";
import { generateHomeBrief, settleBriefWithTemplates } from "#home/generateBrief";
import { createJob } from "#lib/jobs/index";

export const GenerateHomeBrief = createJob({
  id: "generate-home-brief",
  payload: Schema.Struct({ memberId: Schema.String, windowEndedAt: Schema.Number }),
  run: Effect.fn("GenerateHomeBriefJob.run")(function* (payload) {
    yield* generateHomeBrief(payload);
  }),
  onFinalFailure: (payload) => settleBriefWithTemplates(payload),
});

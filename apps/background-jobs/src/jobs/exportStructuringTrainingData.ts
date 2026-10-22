import { Effect } from "effect";
import { runStructuringExport } from "#circleChat/export/run";
import { ExportStructuringTrainingDataDefinition } from "#jobDefinitions/exportStructuringTrainingData";
import { implementJob } from "#lib/jobs/index";

export const ExportStructuringTrainingData = implementJob(ExportStructuringTrainingDataDefinition, {
  run: Effect.fn("ExportStructuringTrainingDataJob.run")(function* () {
    const result = yield* runStructuringExport;

    yield* Effect.annotateCurrentSpan({ outcome: result._tag });
  }),
});

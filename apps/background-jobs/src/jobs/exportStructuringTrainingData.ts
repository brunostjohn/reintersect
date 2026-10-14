import { Effect, Schema } from "effect";
import { runStructuringExport } from "#circleChat/export/run";
import { createJob } from "#lib/jobs/index";

export const ExportStructuringTrainingData = createJob({
  id: "export-structuring-training-data",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("ExportStructuringTrainingDataJob.run")(function* () {
    const result = yield* runStructuringExport;

    yield* Effect.annotateCurrentSpan({ outcome: result._tag });
  }),
});

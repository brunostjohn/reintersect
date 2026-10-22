import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ExportStructuringTrainingDataDefinition = defineJob({
  id: "export-structuring-training-data",
  payload: Schema.Struct({}),
  concurrency: 1,
});

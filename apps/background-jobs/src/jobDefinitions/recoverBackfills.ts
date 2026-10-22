import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecoverBackfillsDefinition = defineJob({
  id: "recover-backfills",
  payload: Schema.Struct({}),
  concurrency: 1,
});

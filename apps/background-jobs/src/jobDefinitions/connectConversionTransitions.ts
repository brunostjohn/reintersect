import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectConversionTransitionsDefinition = defineJob({
  id: "connect-conversion-transitions",
  payload: Schema.Struct({}),
  concurrency: 1,
});

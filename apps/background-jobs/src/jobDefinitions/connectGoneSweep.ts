import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectGoneSweepDefinition = defineJob({
  id: "connect-gone-sweep",
  payload: Schema.Struct({}),
  concurrency: 1,
});

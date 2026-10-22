import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectPruneDefinition = defineJob({
  id: "connect-prune",
  payload: Schema.Struct({}),
  concurrency: 1,
});

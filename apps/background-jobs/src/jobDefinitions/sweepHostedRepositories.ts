import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepHostedRepositoriesDefinition = defineJob({
  id: "sweep-hosted-repositories",
  payload: Schema.Struct({}),
});

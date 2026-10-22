import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ForceReleaseStuckGenerationsDefinition = defineJob({
  id: "force-release-stuck-generations",
  payload: Schema.Struct({}),
});

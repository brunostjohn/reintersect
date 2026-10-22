import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepExpiredCodingSandboxesDefinition = defineJob({
  id: "sweep-expired-coding-sandboxes",
  payload: Schema.Struct({}),
});

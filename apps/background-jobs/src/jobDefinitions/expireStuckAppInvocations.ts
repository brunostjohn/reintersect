import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ExpireStuckAppInvocationsDefinition = defineJob({
  id: "expire-stuck-app-invocations",
  payload: Schema.Struct({}),
});

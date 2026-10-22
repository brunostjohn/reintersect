import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SettleDmCallDefinition = defineJob({
  id: "settle-dm-call",
  payload: Schema.Struct({
    callId: Schema.String,
    trigger: Schema.Literal("timeout", "declined", "ended"),
  }),
});

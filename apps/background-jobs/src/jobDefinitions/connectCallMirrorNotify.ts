import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectCallMirrorNotifyDefinition = defineJob({
  id: "connect-call-mirror-notify",
  payload: Schema.Struct({
    mirrorId: Schema.String,
    notification: Schema.Literal("started", "summaryReady"),
  }),
});

import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepStaleQueuedMessagesDefinition = defineJob({
  id: "sweep-stale-queued-messages",
  payload: Schema.Struct({}),
});

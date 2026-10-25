import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const DropAbandonedStagedMessagesDefinition = defineJob({
  id: "drop-abandoned-staged-messages",
  payload: Schema.Struct({}),
});

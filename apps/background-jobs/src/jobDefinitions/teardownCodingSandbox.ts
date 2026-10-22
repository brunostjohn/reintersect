import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const TeardownCodingSandboxDefinition = defineJob({
  id: "teardown-coding-sandbox",
  payload: Schema.Struct({ conversationId: Schema.String }),
});

import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSlackProbeActivityDefinition = defineJob({
  id: "chat-import-probe-activity",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});

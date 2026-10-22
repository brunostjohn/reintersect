import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportProposeCirclesDefinition = defineJob({
  id: "chat-import-propose-circles",
  payload: Schema.Struct({ importId: Schema.String, request: Schema.Int }),
  concurrency: 4,
});

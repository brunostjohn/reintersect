import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportCreateCirclesDefinition = defineJob({
  id: "chat-import-create-circles",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
});

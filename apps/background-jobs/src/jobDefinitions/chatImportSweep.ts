import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSweepDefinition = defineJob({
  id: "chat-import-sweep",
  payload: Schema.Struct({}),
  concurrency: 1,
});

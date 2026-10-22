import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSlackSnapshotDefinition = defineJob({
  id: "chat-import-snapshot",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
});

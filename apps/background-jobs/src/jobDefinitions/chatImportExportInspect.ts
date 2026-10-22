import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportExportInspectDefinition = defineJob({
  id: "chat-import-export-inspect",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
});

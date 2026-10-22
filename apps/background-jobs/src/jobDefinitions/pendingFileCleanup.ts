import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const PendingFileCleanupDefinition = defineJob({
  id: "pending-file-cleanup",
  payload: Schema.Struct({}),
});

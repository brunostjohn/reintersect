import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const DeletedFileCleanupDefinition = defineJob({
  id: "deleted-file-cleanup",
  payload: Schema.Struct({}),
});

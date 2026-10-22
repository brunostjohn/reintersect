import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportAvatarsDefinition = defineJob({
  id: "chat-import-avatars",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});

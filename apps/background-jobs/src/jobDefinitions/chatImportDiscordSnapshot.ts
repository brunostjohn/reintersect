import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportDiscordSnapshotDefinition = defineJob({
  id: "chat-import-discord-snapshot",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 4,
});

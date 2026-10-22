import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportDiscordLeaveDefinition = defineJob({
  id: "chat-import-discord-leave",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});

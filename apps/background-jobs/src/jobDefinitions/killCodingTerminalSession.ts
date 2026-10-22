import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const KillCodingTerminalSessionDefinition = defineJob({
  id: "kill-coding-terminal-session",
  payload: Schema.Struct({
    conversationId: Schema.String,
    tabId: Schema.String,
  }),
});

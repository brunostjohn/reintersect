import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ExtractCircleChatSmalltalkMemoryDefinition = defineJob({
  id: "extract-circle-chat-smalltalk-memory",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    trigger: Schema.Literal("window", "sweep", "more"),
  }),
});

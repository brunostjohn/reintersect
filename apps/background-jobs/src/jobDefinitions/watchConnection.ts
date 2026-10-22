import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const WATCH_CONCURRENCY = 100;

export const WatchConnectionDefinition = defineJob({
  id: "watch-connection",
  concurrency: WATCH_CONCURRENCY,
  payload: Schema.Struct({
    memberId: Schema.String,
    chatId: Schema.String,
    messageId: Schema.String,
    toolCallId: Schema.String,
    connectedAccountId: Schema.String,
    toolkitSlug: Schema.String,
    watchId: Schema.String,
  }),
});

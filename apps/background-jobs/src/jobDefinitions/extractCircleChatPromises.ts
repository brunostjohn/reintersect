import { Schema } from "effect";
import { CIRCLE_CHAT_PROMISES_JOB } from "#dmExtras/promises/lane";
import { defineJob } from "#lib/jobs/defineJob";

export const ExtractCircleChatPromisesDefinition = defineJob({
  id: CIRCLE_CHAT_PROMISES_JOB,
  payload: Schema.Struct({ teamId: Schema.String, deadlineAt: Schema.Number }),
});

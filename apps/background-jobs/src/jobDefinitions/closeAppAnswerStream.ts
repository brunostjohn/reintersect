import { APP_ANSWER_STREAM_CLOSE_JOB } from "@reintersect/effect/services/appInvocationJobIds";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CloseAppAnswerStreamDefinition = defineJob({
  id: APP_ANSWER_STREAM_CLOSE_JOB,
  payload: Schema.Struct({ invocationId: Schema.String }),
});

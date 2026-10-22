import { APP_ANSWER_MIRROR_RESYNC_JOB } from "@reintersect/effect/services/appInvocationJobIds";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ResyncAppAnswerMirrorDefinition = defineJob({
  id: APP_ANSWER_MIRROR_RESYNC_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
});

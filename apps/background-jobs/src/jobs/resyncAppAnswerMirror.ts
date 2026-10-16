import { APP_ANSWER_MIRROR_RESYNC_JOB, resyncAppAnswerMirror } from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const ResyncAppAnswerMirror = createJob({
  id: APP_ANSWER_MIRROR_RESYNC_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  run: Effect.fn("jobs.resyncAppAnswerMirror")(function* ({ messageId }) {
    yield* resyncAppAnswerMirror(messageId);
  }),
});

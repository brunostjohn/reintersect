import {
  APP_ANSWER_STREAM_CLOSE_JOB,
  closeLapsedAppAnswerStream,
} from "@reintersect/effect/services";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

export const CloseAppAnswerStream = createJob({
  id: APP_ANSWER_STREAM_CLOSE_JOB,
  payload: Schema.Struct({ invocationId: Schema.String }),
  run: Effect.fn("jobs.closeAppAnswerStream")(function* ({ invocationId }) {
    yield* closeLapsedAppAnswerStream(invocationId);
  }),
});

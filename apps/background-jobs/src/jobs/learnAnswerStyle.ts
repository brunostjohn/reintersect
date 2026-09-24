import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { learnAnswerStyle } from "#memory/answerStyle";

export const LearnAnswerStyle = createJob({
  id: "learn-answer-style",
  payload: Schema.Struct({ feedbackId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.learnAnswerStyle")(function* ({ feedbackId }) {
    yield* learnAnswerStyle({ feedbackId });
  }),
});

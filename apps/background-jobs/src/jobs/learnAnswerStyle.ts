import { Effect } from "effect";
import { LearnAnswerStyleDefinition } from "#jobDefinitions/learnAnswerStyle";
import { implementJob } from "#lib/jobs/index";
import { learnAnswerStyle } from "#memory/answerStyle";

export const LearnAnswerStyle = implementJob(LearnAnswerStyleDefinition, {
  run: Effect.fn("jobs.learnAnswerStyle")(function* ({ feedbackId }) {
    yield* learnAnswerStyle({ feedbackId });
  }),
});

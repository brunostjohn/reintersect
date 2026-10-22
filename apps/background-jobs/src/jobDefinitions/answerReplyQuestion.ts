import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ANSWER_REPLY_QUESTION_JOB = "answer-reply-question";

export const AnswerReplyQuestionDefinition = defineJob({
  id: ANSWER_REPLY_QUESTION_JOB,
  payload: Schema.Struct({ replyId: Schema.String }),
  concurrency: 2,
});

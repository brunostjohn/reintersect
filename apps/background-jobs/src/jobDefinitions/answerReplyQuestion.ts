import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ANSWER_REPLY_QUESTION_JOB = "answer-reply-question";

export const AnswerReplyQuestionDefinition = defineJob({
  id: ANSWER_REPLY_QUESTION_JOB,
  payload: Schema.Struct({ replyId: Schema.String }),
  concurrency: 2,
});

export const REPLY_HINT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export const replyHintKey = (replyId: string, writtenAt: number) =>
  `reply-hint-${replyId}-${writtenAt}`;

import type {
  MultiChoiceQuestion,
  MultiChoiceQuestionAnswer,
} from "$lib/components/agents/clientTools/multiChoice/lib";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

type SingleLineAnswer = Exclude<MultiChoiceQuestionAnswer, { selected: "replies" }>;

export const multiChoiceReplyLine = (question: MultiChoiceQuestion | undefined, reply: string) =>
  question?.replies.some((choice) => choice.reply === reply && choice.recommended === true)
    ? m.agents_activity_questions_answer_recommended({ reply })
    : reply;

export const multiChoiceAnswerLine = (
  question: MultiChoiceQuestion | undefined,
  answer: SingleLineAnswer,
) =>
  Match.value(answer).pipe(
    Match.discriminatorsExhaustive("selected")({
      reply: ({ reply }) => multiChoiceReplyLine(question, reply),
      userTyped: ({ answer: typed }) => typed,
      skipped: () => m.common_status_skipped(),
    }),
  );

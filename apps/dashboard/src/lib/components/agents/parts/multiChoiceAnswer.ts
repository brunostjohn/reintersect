import type { DeepPartial } from "ai";
import type {
  MultiChoiceQuestion,
  MultiChoiceQuestionAnswer,
} from "$lib/components/agents/clientTools/multiChoice/lib";
import { m } from "@reintersect/copy/messages";

type AnsweredQuestion = DeepPartial<MultiChoiceQuestion> | undefined;

type QuestionAnswer = DeepPartial<MultiChoiceQuestionAnswer> | undefined;

export const multiChoiceReplyLine = (question: AnsweredQuestion, reply: string) =>
  question?.replies?.some((choice) => choice?.reply === reply && choice.recommended === true)
    ? m.agents_activity_questions_answer_recommended({ reply })
    : reply;

export const multiChoiceAnswerLine = (question: AnsweredQuestion, answer: QuestionAnswer) => {
  if (answer?.selected === "skipped") return m.common_status_skipped();
  if (answer?.selected === "userTyped") return answer.answer;
  if (answer?.selected !== "reply" || answer.reply === undefined) return;

  return multiChoiceReplyLine(question, answer.reply);
};

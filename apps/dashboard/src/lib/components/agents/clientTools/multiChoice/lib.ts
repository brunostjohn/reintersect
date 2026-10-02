import type { MultiChoiceOutput } from "@reintersect/effect/schema";
import type { ClientToolProps } from "$lib/components/agents/parts/types";

export type MultiChoiceInput = ClientToolProps<"multiChoice">["input"];

export type MultiChoiceQuestion = MultiChoiceInput["questions"][number];

export type MultiChoiceReply = MultiChoiceQuestion["replies"][number];

export type MultiChoiceQuestionAnswer = (typeof MultiChoiceOutput.Type)["answers"][number];

type WithoutQuestion<Answer> = Answer extends MultiChoiceQuestionAnswer
  ? Omit<Answer, "question">
  : never;

export type MultiChoiceAnswer = WithoutQuestion<MultiChoiceQuestionAnswer>;

export const EASE = "transition-colors duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]";

export const ANSWER_ECHO_MS = 220;

const SKIPPED = { selected: "skipped" } as const;

interface TogglePickOptions {
  replies: ReadonlyArray<MultiChoiceReply>;
  picks: ReadonlyArray<string>;
  reply: string;
}

export const togglePick = ({ replies, picks, reply }: TogglePickOptions) =>
  replies
    .map((choice) => choice.reply)
    .filter((offered) => (offered === reply ? !picks.includes(offered) : picks.includes(offered)));

export const pendingAnswer = (draft: string, picks: ReadonlyArray<string>): MultiChoiceAnswer => {
  const typed = draft.trim();

  if (typed) return { selected: "userTyped", answer: typed };
  if (picks.length > 0) return { selected: "replies", replies: picks };

  return SKIPPED;
};

export const multiChoiceOutput = (
  questions: ReadonlyArray<MultiChoiceQuestion>,
  answers: Partial<Record<number, MultiChoiceAnswer>>,
) => ({
  answers: questions.map((question, index) => ({
    question: question.title,
    ...(answers[index] ?? SKIPPED),
  })),
});

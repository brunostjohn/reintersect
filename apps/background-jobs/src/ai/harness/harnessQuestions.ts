import type { MultiChoiceOutput } from "@reintersect/effect/schema";
import type { InferToolInput } from "ai";
import type { multiChoice } from "#ai/clientTools/multiChoice.client";
import { Array, Match, Option, Schema } from "effect";

export const HARNESS_QUESTIONS_TOOL_NAME = "askUserQuestions";

const CARD_MIN_REPLIES = 2;

const CARD_MAX_QUESTIONS = 4;

const ALL_ANSWERED = "The member answered the questions you asked.";

const SOME_ANSWERED = "The member answered some of the questions you asked.";

const ALL_DECLINED =
  "The member declined to answer the questions you asked. Continue with your best judgement, or ask differently.";

const SKIPPED = "They skipped this question.";

export const HarnessQuestionsInput = Schema.Struct({
  allowPartialAnswers: Schema.Boolean,
  questions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      question: Schema.String,
      header: Schema.optional(Schema.String),
      options: Schema.optional(
        Schema.Array(
          Schema.Struct({
            id: Schema.String,
            label: Schema.String,
            description: Schema.optional(Schema.String),
            preview: Schema.optional(Schema.String),
          }),
        ),
      ),
      allowMultiple: Schema.optional(Schema.Boolean),
      allowFreeForm: Schema.optional(
        Schema.Union(Schema.Boolean, Schema.Struct({ secret: Schema.Boolean })),
      ),
    }),
  ),
});

export type HarnessQuestionsInput = typeof HarnessQuestionsInput.Type;

type HarnessQuestionOption = NonNullable<
  HarnessQuestionsInput["questions"][number]["options"]
>[number];

export type MultiChoiceInput = InferToolInput<typeof multiChoice>;

type MultiChoiceAnswer = (typeof MultiChoiceOutput.Type)["answers"][number];

export const harnessQuestionsToMultiChoice = ({ questions }: HarnessQuestionsInput) =>
  ({
    questions: Array.map(questions, ({ question, header, options = [], allowMultiple }) => ({
      title: question,
      ...(header !== undefined && { subtitle: header }),
      ...(allowMultiple === true && { multiSelect: true }),
      replies: Array.map(options, ({ label, description }) => ({
        reply: label,
        replySubtitle: description ?? "",
      })),
    })),
  }) satisfies MultiChoiceInput;

export const fitsQuestionCard = ({ questions }: HarnessQuestionsInput) =>
  Array.isNonEmptyReadonlyArray(questions) &&
  questions.length <= CARD_MAX_QUESTIONS &&
  Array.every(questions, ({ options = [] }) => options.length >= CARD_MIN_REPLIES);

const optionLine = ({ label, description }: HarnessQuestionOption) =>
  description === undefined || description.length === 0
    ? `- ${label}`
    : `- ${label}: ${description}`;

export const harnessQuestionsText = ({ questions }: HarnessQuestionsInput) =>
  Array.join(
    Array.map(questions, ({ question, options = [] }) =>
      Array.join([question, ...Array.map(options, optionLine)], "\n"),
    ),
    "\n\n",
  );

const quoted = (text: string) => JSON.stringify(text);

const answerSentence = (answer: MultiChoiceAnswer) =>
  Match.value(answer).pipe(
    Match.discriminatorsExhaustive("selected")({
      reply: ({ reply }) => `They chose ${quoted(reply)}.`,
      replies: ({ replies }) => `They chose ${Array.join(Array.map(replies, quoted), ", ")}.`,
      userTyped: ({ answer: typed }) => `They answered in their own words: ${quoted(typed)}.`,
      skipped: () => SKIPPED,
    }),
  );

const isAnswered = (answer: Option.Option<MultiChoiceAnswer>) =>
  Option.exists(answer, ({ selected }) => selected !== "skipped");

export interface RenderQuestionAnswerPromptOptions {
  readonly questions: MultiChoiceInput["questions"];
  readonly output: typeof MultiChoiceOutput.Type;
}

export const renderQuestionAnswerPrompt = ({
  questions,
  output,
}: RenderQuestionAnswerPromptOptions) => {
  const answers = Array.map(questions, ({ title }, index) => ({
    title,
    answer: Array.get(output.answers, index),
  }));
  const answeredCount = Array.filter(answers, ({ answer }) => isAnswered(answer)).length;

  if (answeredCount === 0) return ALL_DECLINED;

  const lines = Array.map(
    answers,
    ({ title, answer }, index) =>
      `${index + 1}. ${quoted(title)} ${Option.match(answer, { onNone: () => SKIPPED, onSome: answerSentence })}`,
  );

  return Array.join(
    [answeredCount === questions.length ? ALL_ANSWERED : SOME_ANSWERED, ...lines],
    "\n",
  );
};

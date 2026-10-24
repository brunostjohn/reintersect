import { Array } from "effect";
import {
  STRUCTURING_LINE_PROMPT_VERSION,
  STRUCTURING_SETTLED_PROMPT_VERSION,
  STRUCTURING_STATUS_PROMPT_VERSION,
  STRUCTURING_TITLE_PROMPT_VERSION,
} from "#circleChat/prompts/cards";

export {
  type CardPromptInput,
  cardTranscript as promptTranscript,
  LineAnswerSchema,
  linePrompt,
  settledPrompt,
  statusPrompt,
  titlePrompt,
} from "#circleChat/prompts/cards";

export const STRUCTURING_EVAL_CARD_PROMPT_VERSION = Array.join(
  [
    `title ${STRUCTURING_TITLE_PROMPT_VERSION}`,
    `line ${STRUCTURING_LINE_PROMPT_VERSION}`,
    `status ${STRUCTURING_STATUS_PROMPT_VERSION}`,
    `settled ${STRUCTURING_SETTLED_PROMPT_VERSION}`,
  ],
  ", ",
);

export const STRUCTURING_EVAL_JUDGE_PROMPT_VERSION = "structuring-eval-card-judge-v1";

export interface JudgePromptOptions {
  readonly field: "title" | "line";
  readonly gold: string;
  readonly candidate: string;
  readonly transcript: string;
}

export const judgePrompt = ({ field, gold, candidate, transcript }: JudgePromptOptions) =>
  Array.join(
    [
      `You grade a machine-written conversation ${field} against a reference ${field} written by a person.`,
      "sameMeaning is 1 to 5: 5 when a reader would learn the same thing from both, 4 when one small detail differs, 3 when the gist matches but an important detail is missing or wrong, 2 when they only share the topic, 1 when they disagree or the candidate is about something else.",
      "specific is true when the candidate names the actual subject (a system, customer, number or person) rather than a generic description.",
      "",
      `Reference ${field}: ${gold}`,
      `Candidate ${field}: ${candidate}`,
      "",
      "Messages:",
      transcript,
    ],
    "\n",
  );

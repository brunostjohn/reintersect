import { Array, pipe } from "effect";
import { promptContextValue, promptMemoryText } from "./contextValue";

export const MEMORY_ANSWER_STYLE_LINE_CAP = 6;

export const MEMORY_ANSWER_STYLE_CHAR_CAP = 400;

const ANSWER_STYLE_FALLBACK_NAME = "the current user";

export interface MemoryAnswerStyleOptions {
  readonly firstName: string;
  readonly rules: ReadonlyArray<string>;
}

interface AnswerStyleLines {
  readonly chars: number;
  readonly lines: ReadonlyArray<string>;
}

const EMPTY_LINES: AnswerStyleLines = { chars: 0, lines: [] };

const withinCaps = (rules: ReadonlyArray<string>) =>
  pipe(
    rules,
    Array.take(MEMORY_ANSWER_STYLE_LINE_CAP),
    Array.map(promptMemoryText),
    Array.filter((rule) => rule.length > 0),
    Array.reduce(EMPTY_LINES, (state, rule) =>
      state.chars + rule.length > MEMORY_ANSWER_STYLE_CHAR_CAP
        ? state
        : { chars: state.chars + rule.length, lines: [...state.lines, `- ${rule}`] },
    ),
  ).lines;

export const answerStyleSection = ({ firstName, rules }: MemoryAnswerStyleOptions) => {
  const lines = withinCaps(rules);
  const name = promptContextValue(firstName) || ANSWER_STYLE_FALLBACK_NAME;

  return Array.isEmptyReadonlyArray(lines)
    ? ""
    : `## How to answer ${name}

These are standing instructions ${name} gave about how answers should read. Follow them every time without mentioning them.

${Array.join(lines, "\n")}`;
};

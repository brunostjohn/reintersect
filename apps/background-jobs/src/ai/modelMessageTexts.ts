import type { AssistantContent, ModelMessage, ToolContent, ToolResultPart, UserContent } from "ai";
import { Array, Match, Option } from "effect";

type ContentPart = Exclude<UserContent | AssistantContent | ToolContent, string>[number];

const toolResultTexts = (output: ToolResultPart["output"]) =>
  Match.value(output).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ value }) => [value],
      "error-text": ({ value }) => [value],
      json: ({ value }) => [JSON.stringify(value)],
      "error-json": ({ value }) => [JSON.stringify(value)],
      content: ({ value }) =>
        Array.filterMap(value, (part) =>
          part.type === "text" ? Option.some(part.text) : Option.none(),
        ),
      "execution-denied": () => Array.empty<string>(),
    }),
  );

const partTexts = (part: ContentPart) =>
  Match.value(part).pipe(
    Match.when({ type: "text" }, ({ text }) => [text]),
    Match.when({ type: "tool-result" }, ({ output }) => toolResultTexts(output)),
    Match.orElse(() => Array.empty<string>()),
  );

const contentTexts = (content: string | ReadonlyArray<ContentPart>) =>
  Match.value(content).pipe(
    Match.when(Match.string, (text) => [text]),
    Match.orElse((parts) => Array.flatMap(parts, partTexts)),
  );

export const modelMessageTexts = (messages: ReadonlyArray<ModelMessage>) =>
  Array.flatMap(messages, (message) =>
    Match.value(message).pipe(
      Match.when({ role: "system" }, () => Array.empty<string>()),
      Match.orElse(({ content }) => contentTexts(content)),
    ),
  );

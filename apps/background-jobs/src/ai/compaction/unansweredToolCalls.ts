import type { AssistantContent, ModelMessage, ToolContent, UserContent } from "ai";
import { Array, HashSet, Option, pipe } from "effect";

type MessagePart =
  | Exclude<UserContent, string>[number]
  | Exclude<AssistantContent, string>[number]
  | ToolContent[number];

const toolCallIds = (message: ModelMessage, type: "tool-call" | "tool-result") => {
  if (typeof message.content === "string") return Array.empty<string>();

  const parts: readonly MessagePart[] = message.content;

  return Array.filterMap(parts, (part) =>
    part.type === type ? Option.some(part.toolCallId) : Option.none(),
  );
};

export const hasUnansweredToolCall = (messages: readonly ModelMessage[]) => {
  const answered = pipe(
    messages,
    Array.flatMap((message) => toolCallIds(message, "tool-result")),
    HashSet.fromIterable,
  );

  return pipe(
    messages,
    Array.filter((message) => message.role === "assistant"),
    Array.flatMap((message) => toolCallIds(message, "tool-call")),
    Array.some((toolCallId) => !HashSet.has(answered, toolCallId)),
  );
};

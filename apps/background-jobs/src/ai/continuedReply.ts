import type { AgentUIMessage } from "#exports/ai/index";
import { Array, Option, pipe } from "effect";

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const INTERRUPTED_TOOL_TEXT =
  "This tool call was interrupted before it finished. Call the tool again if its result is still needed.";

const isToolPart = (part: AgentUIMessagePart) =>
  part.type.startsWith("tool-") || part.type === "dynamic-tool";

const isUnansweredToolPart = (part: AgentUIMessagePart) =>
  isToolPart(part) &&
  "state" in part &&
  (part.state === "input-streaming" || part.state === "input-available");

const carriesModelContent = (part: AgentUIMessagePart) =>
  part.type === "text" || part.type === "file" || isToolPart(part);

const settleToolPart = (part: AgentUIMessagePart): AgentUIMessagePart =>
  isUnansweredToolPart(part)
    ? ({ ...part, state: "output-error", errorText: INTERRUPTED_TOOL_TEXT } as AgentUIMessagePart)
    : part;

const dropTrailingReasoning = (parts: ReadonlyArray<AgentUIMessagePart>) =>
  pipe(
    Array.findLastIndex(parts, carriesModelContent),
    Option.getOrElse(() => -1),
    (lastContentIndex) =>
      Array.filter(parts, (part, index) => index <= lastContentIndex || part.type !== "reasoning"),
  );

const settleContinuedReply = (message: AgentUIMessage): AgentUIMessage => ({
  ...message,
  parts: dropTrailingReasoning(Array.map(message.parts, settleToolPart)),
});

export const settleContinuedTail = (
  messages: ReadonlyArray<AgentUIMessage>,
): ReadonlyArray<AgentUIMessage> =>
  pipe(
    Array.last(messages),
    Option.filter((message) => message.role === "assistant"),
    Option.map(settleContinuedReply),
    Option.match({
      onNone: () => messages,
      onSome: (trailing) =>
        Array.match(trailing.parts, {
          onEmpty: () => Array.dropRight(messages, 1),
          onNonEmpty: () => Array.append(Array.dropRight(messages, 1), trailing),
        }),
    }),
  );

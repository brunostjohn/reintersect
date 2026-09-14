import type {
  AssistantContent,
  AssistantModelMessage,
  ModelMessage,
  TextPart,
  ToolCallPart,
  ToolContent,
  ToolModelMessage,
  ToolResultPart,
  UserContent,
  UserModelMessage,
} from "ai";
import { Array, Option, pipe } from "effect";
import { estimateSerializedTokens } from "./estimate";

const TOOL_PART_CHAR_LIMIT = 16_000;
const COMPACTION_INPUT_WINDOW_FRACTION = 0.9;
const COMPACTION_PROMPT_RESERVE_TOKENS = 4000;

type UserPart = Exclude<UserContent, string>[number];

type AssistantPart = Exclude<AssistantContent, string>[number];

type ToolPart = ToolContent[number];

type ToolResultOutput = ToolResultPart["output"];

type ToolResultContent = Extract<ToolResultOutput, { type: "content" }>["value"][number];

const clip = (text: string) =>
  text.length <= TOOL_PART_CHAR_LIMIT
    ? text
    : `${text.slice(0, TOOL_PART_CHAR_LIMIT)}\n[truncated]`;

const contentEntryText = (entry: ToolResultContent) => {
  if (entry.type === "text") return entry.text;
  if (entry.type === "custom") return "";

  const mediaType = "mediaType" in entry ? entry.mediaType : undefined;
  const kind =
    entry.type.startsWith("image") || mediaType?.startsWith("image") === true ? "image" : "file";

  return mediaType === undefined ? `[${kind}]` : `[${kind} ${mediaType}]`;
};

const toolResultOutputText = (output: ToolResultOutput) => {
  if (output.type === "text" || output.type === "error-text") return output.value;
  if (output.type === "json" || output.type === "error-json") return JSON.stringify(output.value);
  if (output.type !== "content") return "";

  return pipe(
    output.value,
    Array.map(contentEntryText),
    Array.filter((text) => text.length > 0),
    Array.join("\n"),
  );
};

const toolCallText = ({ toolCallId, toolName, input }: ToolCallPart) =>
  `<tool_call name="${toolName}" id="${toolCallId}">\n${clip(JSON.stringify(input) ?? "")}\n</tool_call>`;

const toolResultText = ({ toolCallId, toolName, output }: ToolResultPart) =>
  `<tool_result name="${toolName}" id="${toolCallId}">\n${clip(toolResultOutputText(output))}\n</tool_result>`;

const keepUserPart = (part: UserPart) => part.type !== "text" || part.text.trim().length > 0;

const assistantPartText = (part: AssistantPart) => {
  if (part.type === "text") return part.text;
  if (part.type === "tool-call") return toolCallText(part);
  if (part.type === "tool-result") return toolResultText(part);

  return "";
};

const toolPartText = (part: ToolPart) => (part.type === "tool-result" ? toolResultText(part) : "");

const textParts = (texts: readonly string[]) =>
  pipe(
    texts,
    Array.filter((text) => text.trim().length > 0),
    Array.map((text): TextPart => ({ type: "text", text })),
  );

const prepareUserMessage = (message: UserModelMessage): Option.Option<ModelMessage> => {
  if (typeof message.content === "string") {
    return message.content.trim().length === 0 ? Option.none() : Option.some(message);
  }

  const content = Array.filter(message.content, keepUserPart);

  return Array.isEmptyArray(content) ? Option.none() : Option.some({ role: "user", content });
};

const prepareAssistantMessage = (message: AssistantModelMessage): Option.Option<ModelMessage> => {
  if (typeof message.content === "string") {
    return message.content.trim().length === 0 ? Option.none() : Option.some(message);
  }

  const content = textParts(Array.map(message.content, assistantPartText));

  return Array.isEmptyArray(content) ? Option.none() : Option.some({ role: "assistant", content });
};

const prepareToolMessage = (message: ToolModelMessage): Option.Option<ModelMessage> => {
  const content = textParts(Array.map(message.content, toolPartText));

  return Array.isEmptyArray(content) ? Option.none() : Option.some({ role: "user", content });
};

const prepareMessage = (message: ModelMessage): Option.Option<ModelMessage> => {
  if (message.role === "user") return prepareUserMessage(message);
  if (message.role === "assistant") return prepareAssistantMessage(message);
  if (message.role === "tool") return prepareToolMessage(message);

  return message.content.trim().length === 0 ? Option.none() : Option.some(message);
};

const omissionMessage = (count: number): ModelMessage => ({
  role: "user",
  content: [
    {
      type: "text",
      text: `[The first ${count} messages of the conversation were omitted from this compaction input because they did not fit.]`,
    },
  ],
});

const fitToBudget = (
  messages: readonly ModelMessage[],
  budgetTokens: number,
): readonly ModelMessage[] =>
  messages.length > 1 && estimateSerializedTokens(messages) > budgetTokens
    ? fitToBudget(Array.drop(messages, 1), budgetTokens)
    : messages;

export interface PrepareCompactionHistoryOptions {
  readonly messages: readonly ModelMessage[];
  readonly contextWindow?: number;
}

export const prepareCompactionHistory = ({
  messages,
  contextWindow,
}: PrepareCompactionHistoryOptions) => {
  const prepared = Array.filterMap(messages, prepareMessage);

  if (contextWindow === undefined) return prepared;

  const budgetTokens =
    Math.floor(contextWindow * COMPACTION_INPUT_WINDOW_FRACTION) - COMPACTION_PROMPT_RESERVE_TOKENS;
  const kept = fitToBudget(prepared, budgetTokens);
  const omitted = prepared.length - kept.length;

  return omitted === 0 ? kept : [omissionMessage(omitted), ...kept];
};

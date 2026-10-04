import type { SubagentMessageEvent } from "./harnessTaskEvents";
import type { HarnessSubagentTranscript, SubagentPart, SubagentToolCall } from "./types";
import { Array, HashMap, Match, Option, Predicate, pipe, Schema } from "effect";
import {
  INPUT_AVAILABLE,
  resultOutcome,
  ToolResultBlock,
  ToolUseBlock,
  toolCallOf,
  toolPart,
} from "./harnessSubagentTools";

interface TranscribedBlocks {
  readonly parts: ReadonlyArray<SubagentPart>;
  readonly calls: HashMap.HashMap<string, SubagentToolCall>;
}

interface BlockContext {
  readonly role: SubagentMessageEvent["type"];
  readonly toolUseResult: Option.Option<unknown>;
}

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const ThinkingBlock = Schema.Struct({ type: Schema.Literal("thinking"), thinking: Schema.String });

const ContentBlock = Schema.Union(TextBlock, ThinkingBlock, ToolUseBlock, ToolResultBlock);

type ContentBlock = typeof ContentBlock.Type;

const transcribeBlock =
  ({ role, toolUseResult }: BlockContext) =>
  (transcribed: TranscribedBlocks, block: ContentBlock): TranscribedBlocks =>
    Match.value(block).pipe(
      Match.withReturnType<TranscribedBlocks>(),
      Match.when({ type: "text" }, ({ text }) =>
        role === "assistant" && text.length > 0
          ? { ...transcribed, parts: [...transcribed.parts, { type: "text", text, state: "done" }] }
          : transcribed,
      ),
      Match.when({ type: "thinking" }, ({ thinking }) =>
        thinking.length > 0
          ? {
              ...transcribed,
              parts: [...transcribed.parts, { type: "reasoning", text: thinking, state: "done" }],
            }
          : transcribed,
      ),
      Match.when({ type: "tool_use" }, (use) => {
        const call = toolCallOf(use);

        return {
          parts: [...transcribed.parts, toolPart(call, INPUT_AVAILABLE)],
          calls: HashMap.set(transcribed.calls, call.toolCallId, call),
        };
      }),
      Match.when({ type: "tool_result" }, (result) =>
        Option.match(HashMap.get(transcribed.calls, result.tool_use_id), {
          onNone: () => transcribed,
          onSome: (call) => ({
            parts: [
              ...transcribed.parts,
              toolPart(call, resultOutcome(call, result, toolUseResult)),
            ],
            calls: HashMap.remove(transcribed.calls, call.toolCallId),
          }),
        }),
      ),
      Match.exhaustive,
    );

const contentBlocks = (content: SubagentMessageEvent["message"]["content"]) =>
  Predicate.isString(content)
    ? Array.of<ContentBlock>({ type: "text", text: content })
    : Array.filterMap(content, (block) => Schema.decodeUnknownOption(ContentBlock)(block));

const ESCAPED_NUL = /(?<!\\)((?:\\\\)*)\\u0000/gu;

const withoutNul = (parts: ReadonlyArray<SubagentPart>): ReadonlyArray<SubagentPart> =>
  JSON.parse(JSON.stringify(parts).replace(ESCAPED_NUL, "$1"));

const toolCallIdOf = (part: SubagentPart) =>
  "toolCallId" in part ? Option.some(part.toolCallId) : Option.none<string>();

export const appendSubagentPart = (parts: ReadonlyArray<SubagentPart>, part: SubagentPart) =>
  pipe(
    toolCallIdOf(part),
    Option.flatMap((toolCallId) =>
      Array.findFirstIndex(parts, (candidate) =>
        Option.contains(toolCallIdOf(candidate), toolCallId),
      ),
    ),
    Option.match({
      onNone: () => Array.append(parts, part),
      onSome: (index) => Array.replace(parts, index, part),
    }),
  );

const startsStep = (transcript: HarnessSubagentTranscript, message: SubagentMessageEvent) =>
  message.type === "assistant" &&
  (message.message.id === undefined ||
    !Option.contains(transcript.lastMessageId, message.message.id));

export const emptySubagentTranscript = (): HarnessSubagentTranscript => ({
  parts: [],
  revision: 0,
  unavailable: false,
  calls: HashMap.empty(),
  lastMessageId: Option.none(),
});

export const transcribeSubagentMessage = (
  transcript: HarnessSubagentTranscript,
  message: SubagentMessageEvent,
): HarnessSubagentTranscript => {
  const blocks = contentBlocks(message.message.content);
  const toolResults = Array.filter(blocks, (block) => block.type === "tool_result");
  const context: BlockContext = {
    role: message.type,
    toolUseResult:
      toolResults.length === 1 ? Option.fromNullable(message.tool_use_result) : Option.none(),
  };
  const initial: TranscribedBlocks = { parts: [], calls: transcript.calls };
  const transcribed = Array.reduce(blocks, initial, transcribeBlock(context));
  const parts: ReadonlyArray<SubagentPart> =
    transcribed.parts.length > 0 && startsStep(transcript, message)
      ? [{ type: "step-start" }, ...withoutNul(transcribed.parts)]
      : withoutNul(transcribed.parts);

  return {
    ...transcript,
    parts: Array.reduce(parts, transcript.parts, appendSubagentPart),
    revision: parts.length > 0 ? transcript.revision + 1 : transcript.revision,
    calls: transcribed.calls,
    lastMessageId:
      message.type === "assistant" && parts.length > 0
        ? Option.orElse(Option.fromNullable(message.message.id), () => transcript.lastMessageId)
        : transcript.lastMessageId,
  };
};

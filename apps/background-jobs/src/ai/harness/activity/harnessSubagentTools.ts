import type { SubagentPart, SubagentToolCall, ToolOutcome } from "./types";
import { Array, Option, Record, Schema } from "effect";

const HOST_TOOL_PREFIX = "mcp__harness-tools__";

const MCP_TOOL_PREFIX = "mcp__";

const NATIVE_TOOL_NAMES: Record.ReadonlyRecord<string, string> = {
  Read: "read",
  Write: "write",
  Edit: "edit",
  Bash: "bash",
  Glob: "glob",
  Grep: "grep",
  WebSearch: "webSearch",
  AskUserQuestion: "askUserQuestions",
};

export const INPUT_AVAILABLE: ToolOutcome = { state: "input-available" };

export const ToolUseBlock = Schema.Struct({
  type: Schema.Literal("tool_use"),
  id: Schema.String,
  name: Schema.String,
  input: Schema.optional(Schema.Unknown),
});

export const ToolResultBlock = Schema.Struct({
  type: Schema.Literal("tool_result"),
  tool_use_id: Schema.String,
  content: Schema.optional(Schema.Unknown),
  is_error: Schema.optionalWith(Schema.Boolean, { nullable: true }),
});

const isTextEntry = Schema.is(Schema.Struct({ text: Schema.String }));

const JsonStructure = Schema.parseJson(
  Schema.Union(
    Schema.Record({ key: Schema.String, value: Schema.Unknown }),
    Schema.Array(Schema.Unknown),
  ),
);

export const toolCallOf = ({ id, name, input }: typeof ToolUseBlock.Type): SubagentToolCall => {
  const call = { toolCallId: id, input: input ?? {} };

  if (name.startsWith(HOST_TOOL_PREFIX)) {
    return {
      ...call,
      toolName: name.slice(HOST_TOOL_PREFIX.length),
      dynamic: false,
      providerExecuted: false,
    };
  }
  if (name.startsWith(MCP_TOOL_PREFIX)) {
    return { ...call, toolName: name, dynamic: true, providerExecuted: true };
  }

  return {
    ...call,
    toolName: Option.getOrElse(Record.get(NATIVE_TOOL_NAMES, name), () => name),
    dynamic: false,
    providerExecuted: true,
  };
};

export const toolPart = (call: SubagentToolCall, outcome: ToolOutcome): SubagentPart => {
  const shared = {
    toolCallId: call.toolCallId,
    input: call.input,
    providerExecuted: call.providerExecuted,
    ...outcome,
  };

  const type: `tool-${string}` = `tool-${call.toolName}`;

  return call.dynamic
    ? { type: "dynamic-tool", toolName: call.toolName, ...shared }
    : { type, ...shared };
};

const entriesOf = (content: unknown) =>
  Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(content);

const contentText = (content: unknown) =>
  Option.match(Schema.decodeUnknownOption(Schema.String)(content), {
    onSome: (text) => text,
    onNone: () =>
      Option.match(entriesOf(content), {
        onSome: (entries) =>
          entries
            .map((entry) => (isTextEntry(entry) ? entry.text : JSON.stringify(entry)))
            .join(""),
        onNone: () => JSON.stringify(content) ?? "",
      }),
  });

const hasNonTextEntry = (content: unknown) =>
  Option.exists(
    entriesOf(content),
    Array.some((entry) => !isTextEntry(entry)),
  );

const fallbackOutput = (
  call: SubagentToolCall,
  { content, is_error }: typeof ToolResultBlock.Type,
) => {
  if (!call.dynamic && call.toolName === "bash") {
    return { exitCode: is_error === true ? 1 : 0, stdout: contentText(content) };
  }
  if (hasNonTextEntry(content)) return content;

  const text = contentText(content);

  return call.dynamic
    ? Option.getOrElse(Schema.decodeUnknownOption(JsonStructure)(text), (): unknown => text)
    : text;
};

const errorTextOf = (output: unknown) =>
  Option.getOrElse(Schema.decodeUnknownOption(Schema.String)(output), () => JSON.stringify(output));

export const resultOutcome = (
  call: SubagentToolCall,
  block: typeof ToolResultBlock.Type,
  toolUseResult: Option.Option<unknown>,
): ToolOutcome => {
  const output = Option.getOrElse(toolUseResult, () => fallbackOutput(call, block));

  return block.is_error === true
    ? { state: "output-error", errorText: errorTextOf(output) }
    : { state: "output-available", output };
};

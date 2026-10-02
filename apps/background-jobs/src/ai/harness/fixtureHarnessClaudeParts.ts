import type { FixtureScriptContext, FixtureToolResult } from "./fixtureHarnessSteps";
import { Array } from "effect";
import { chunks, emit, fixtureUsage } from "./fixtureHarnessSteps";

export interface ClaudeFixtureTool {
  readonly index: number;
  readonly toolName: string;
  readonly nativeName: string;
  readonly input: FixtureToolResult;
  readonly result: FixtureToolResult;
  readonly streamed: boolean;
}

export interface ClaudeSystemEventOptions {
  readonly label: string;
  readonly fields: Readonly<Record<string, unknown>>;
}

const STOP = { unified: "stop", raw: "stop" } as const;

export const RESOLVED_SUBAGENT_MODEL = "claude-sonnet-5-5";

export const claudeToolCallId = ({ turn }: FixtureScriptContext, index: number) =>
  `toolu_fixture_${turn}_${index}`;

export const claudeTextId = ({ turn }: FixtureScriptContext, index: number) =>
  `fixture-text-${turn}-${index}`;

export const claudeReasoningId = ({ turn }: FixtureScriptContext, index: number) =>
  `fixture-thinking-${turn}-${index}`;

export const claudeUuid = ({ turn }: FixtureScriptContext, label: string) =>
  `fixture-${turn}-${label}`;

export const claudeOutputFile = (context: FixtureScriptContext, taskId: string) =>
  `/tmp/claude-1000/-reintersect-sandbox/${context.nativeSessionId}/tasks/${taskId}.output`;

export const claudeRaw = (rawValue: Readonly<Record<string, unknown>>) =>
  emit({ type: "raw", rawValue });

export const claudeMessageStop = (context: FixtureScriptContext, label: string) =>
  claudeRaw({
    type: "stream_event",
    event: { type: "message_stop" },
    session_id: context.nativeSessionId,
    parent_tool_use_id: null,
    uuid: claudeUuid(context, label),
    usage: {},
  });

export const claudeSystemEvent = (
  context: FixtureScriptContext,
  { label, fields }: ClaudeSystemEventOptions,
) =>
  claudeRaw({
    type: "system",
    ...fields,
    uuid: claudeUuid(context, label),
    session_id: context.nativeSessionId,
  });

export const claudeToolCall = (context: FixtureScriptContext, tool: ClaudeFixtureTool) => {
  const toolCallId = claudeToolCallId(context, tool.index);
  const input = JSON.stringify(tool.input);
  const call = emit({
    type: "tool-call",
    toolCallId,
    toolName: tool.toolName,
    nativeName: tool.nativeName,
    input,
    providerExecuted: true,
  });

  if (!tool.streamed) return [call];

  return [
    emit({
      type: "tool-input-start",
      id: toolCallId,
      toolName: tool.toolName,
      providerExecuted: true,
    }),
    ...Array.map(chunks(input, 24), (delta) =>
      emit({ type: "tool-input-delta", id: toolCallId, delta }),
    ),
    call,
    emit({ type: "tool-input-end", id: toolCallId }),
  ];
};

export const claudeToolResult = (context: FixtureScriptContext, tool: ClaudeFixtureTool) =>
  emit({
    type: "tool-result",
    toolCallId: claudeToolCallId(context, tool.index),
    toolName: tool.toolName,
    result: tool.result,
    isError: false,
  });

export const claudeFinishStep = (input: number, output: number) =>
  emit({ type: "finish-step", finishReason: STOP, usage: fixtureUsage(input, output) });

export const claudeToolStep = (context: FixtureScriptContext, tool: ClaudeFixtureTool) => [
  ...claudeToolCall(context, tool),
  claudeMessageStop(context, `tool-${tool.index}`),
  claudeToolResult(context, tool),
  claudeFinishStep(16_935 + tool.index * 160, 89),
];

export const claudeFinish = (context: FixtureScriptContext) =>
  emit({
    type: "finish",
    finishReason: STOP,
    totalUsage: fixtureUsage(53_006, 611),
    harnessMetadata: {
      "claude-code": { costUsd: 0.0625, sessionId: context.nativeSessionId },
    },
  });

export const claudeBashResult = (stdout: string) => ({
  stdout,
  stderr: "",
  interrupted: false,
  isImage: false,
  noOutputExpected: false,
});

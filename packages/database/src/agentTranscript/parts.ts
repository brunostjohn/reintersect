import type { ToolUIPart, UITools } from "ai";
import type { TranscriptCloserKind, TranscriptPart } from "#agentTranscript/types";
import { Option, Schema } from "effect";
import {
  CODING_TOOL_NAMES,
  type CodingToolName,
  RETIRED_CODING_TOOL_NAMES,
} from "#agentTranscript/codingToolNames";
import { isHarnessChainPart } from "#agentTranscript/harnessTools";

const TOOL_PART_PREFIX = "tool-";

const CODING_TOOL_NAME_SET: ReadonlySet<string> = new Set([
  ...CODING_TOOL_NAMES,
  ...RETIRED_CODING_TOOL_NAMES,
]);

const HIDDEN_CODING_TOOL_NAMES: ReadonlySet<string> = new Set([
  "ListRepositories",
  "CheckCommand",
  "CheckTasks",
  "ReadCommandOutput",
  "SendCommandInput",
  "StopCommand",
] satisfies CodingToolName[]);

export const APP_BUILDER_TOOL_PART_TYPES = [
  "tool-ShowAppPreview",
  "tool-TryAppPreview",
  "tool-ProposeAppPublish",
  "tool-LinkAppRepository",
] as const;

export type AppBuilderToolPartType = (typeof APP_BUILDER_TOOL_PART_TYPES)[number];

export const HOSTED_REPOSITORY_TOOL_PART_TYPES = [
  "tool-ListHostedRepositories",
  "tool-CreateHostedRepository",
  "tool-CloneHostedRepository",
  "tool-PullHostedRepository",
  "tool-PushHostedRepository",
] as const;

export type HostedRepositoryToolPartType = (typeof HOSTED_REPOSITORY_TOOL_PART_TYPES)[number];

const CHAIN_PART_TYPES: ReadonlySet<string> = new Set([
  ...APP_BUILDER_TOOL_PART_TYPES,
  ...HOSTED_REPOSITORY_TOOL_PART_TYPES,
  "tool-multiChoice",
  "tool-createConnection",
  "tool-SetTodos",
  "tool-AddTodo",
  "tool-MarkTodoDone",
  "tool-UpdateTodoStatus",
  "tool-TodoWrite",
  "tool-SearchConnectorTools",
  "tool-ExecuteConnectorTools",
  "tool-ConnectorWorkbench",
  "tool-ViewAsset",
  "tool-FindInAsset",
  "tool-RenderAssetPage",
  "tool-WaitForVideo",
  "tool-ViewLink",
  "tool-FindInLink",
  "tool-LookupEmoji",
  "tool-ListEmojis",
]);

const INTEGRATION_TOOL_PART_TYPE = /^tool-(?:integration_(?:insert|action)_|mcp_.+__)/u;

const DeclaredToolState = Schema.Literal(
  "input-available",
  "approval-requested",
  "approval-responded",
  "output-available",
  "output-error",
  "output-denied",
);

export const ReportProgressPart = Schema.Struct({
  type: Schema.Literal("tool-ReportProgress"),
  input: Schema.Struct({ update: Schema.String }),
});

export const TaskOutcomePart = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("tool-TaskComplete"),
    state: DeclaredToolState,
    input: Schema.Struct({ summary: Schema.String }),
  }),
  Schema.Struct({
    type: Schema.Literal("tool-TaskFailed"),
    state: DeclaredToolState,
    input: Schema.Struct({ reason: Schema.String }),
  }),
);

const hasWords = (text: string) => text.trim().length > 0;

export const isToolPart = (part: TranscriptPart): part is ToolUIPart<UITools> =>
  part.type.startsWith(TOOL_PART_PREFIX);

export const codingToolName = (part: TranscriptPart) =>
  Option.liftPredicate(part, isToolPart).pipe(
    Option.map(({ type }) => type.slice(TOOL_PART_PREFIX.length)),
    Option.filter((name) => CODING_TOOL_NAME_SET.has(name)),
  );

const isVisibleTextPart = (part: TranscriptPart) => part.type === "text" && hasWords(part.text);

export const isErrorPart = (part: TranscriptPart) => part.type === "data-agentError";

export const isProgressUpdatePart = (part: TranscriptPart) =>
  Schema.decodeUnknownOption(ReportProgressPart)(part).pipe(
    Option.exists(({ input }) => hasWords(input.update)),
  );

export const isTaskOutcomePart = (part: TranscriptPart) =>
  Schema.decodeUnknownOption(TaskOutcomePart)(part).pipe(
    Option.exists(({ input }) => hasWords("summary" in input ? input.summary : input.reason)),
  );

export const isChainPart = (part: TranscriptPart) =>
  Option.match(codingToolName(part), {
    onSome: (name) => !HIDDEN_CODING_TOOL_NAMES.has(name),
    onNone: () =>
      part.type === "reasoning"
        ? hasWords(part.text) || part.state === "streaming"
        : CHAIN_PART_TYPES.has(part.type) ||
          INTEGRATION_TOOL_PART_TYPE.test(part.type) ||
          isHarnessChainPart(part),
  });

export const closerKind = (part: TranscriptPart) => {
  if (isVisibleTextPart(part)) return Option.some<TranscriptCloserKind>("text");
  if (isErrorPart(part)) return Option.some<TranscriptCloserKind>("error");
  if (isProgressUpdatePart(part)) return Option.some<TranscriptCloserKind>("update");
  if (isTaskOutcomePart(part)) return Option.some<TranscriptCloserKind>("outcome");

  return Option.none<TranscriptCloserKind>();
};

export const getReasoningHeading = (text: string) => {
  const started = text.trimStart();
  const lineEnd = started.indexOf("\n");
  const line = (lineEnd === -1 ? started : started.slice(0, lineEnd)).trim();

  if (!line.startsWith("**")) return;

  const closingIndex = line.indexOf("**", 2);

  if (closingIndex === -1) return line.slice(2).trim();
  if (hasWords(line.slice(closingIndex + 2))) return;

  return line.slice(2, closingIndex).trim();
};

export const startsWithReasoningHeading = (text: string) => getReasoningHeading(text) !== undefined;

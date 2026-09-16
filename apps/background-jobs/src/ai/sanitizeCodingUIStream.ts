import type { InferUIMessageChunk } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { redactExactValues, redactSecrets } from "@reintersect/effect/utils";
import { Predicate, Stream } from "effect";
import { visibleRuntimeText } from "#services/codingWorkspaceHelpers";

type Chunk = InferUIMessageChunk<AgentUIMessage>;
type ActiveCalls = ReadonlyMap<string, string>;
type SanitizedChunk = [ActiveCalls, Chunk];

const SOURCE_FAITHFUL_TOOLS = new Set([
  "ListFiles",
  "ReadFile",
  "SearchFiles",
  "EditFile",
  "CreateFile",
  "DeleteFile",
  "GitDiff",
]);
const RUNTIME_PATH_INPUT_TOOLS = new Set(["RunCommand", "StartCommand", "RunCode", "PublishFiles"]);

interface SanitizerContext {
  readonly codingToolNames: ReadonlySet<string>;
  readonly sensitiveValues: ReadonlyArray<string>;
}

const mapUnknownStrings = (value: unknown, transform: (text: string) => string): unknown => {
  if (Predicate.isString(value)) return transform(value);
  if (Array.isArray(value)) return value.map((entry) => mapUnknownStrings(entry, transform));
  if (!Predicate.isRecord(value)) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, mapUnknownStrings(entry, transform)]),
  );
};

const redactUnknown = (value: unknown, context: SanitizerContext) =>
  mapUnknownStrings(value, (text) => redactSecrets(text, context.sensitiveValues));

const visibleRuntimeUnknown = (value: unknown, context: SanitizerContext) =>
  mapUnknownStrings(value, (text) => visibleRuntimeText(text, context.sensitiveValues));

const sourceFaithfulUnknown = (value: unknown, context: SanitizerContext) =>
  mapUnknownStrings(value, (text) => redactExactValues(text, context.sensitiveValues));

const sanitizeInput = (value: unknown, toolName: string, context: SanitizerContext) => {
  if (SOURCE_FAITHFUL_TOOLS.has(toolName)) return sourceFaithfulUnknown(value, context);

  const redactEntry = RUNTIME_PATH_INPUT_TOOLS.has(toolName)
    ? visibleRuntimeUnknown
    : redactUnknown;
  if (!Predicate.isRecord(value)) return redactEntry(value, context);
  const environment = Predicate.isRecord(value.env) ? value.env : undefined;

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      key === "env" && environment !== undefined
        ? Object.fromEntries(Object.keys(environment).map((name) => [name, "[Redacted]"]))
        : redactEntry(entry, context),
    ]),
  );
};

const without = (calls: ActiveCalls, toolCallId: string) => {
  const next = new Map(calls);
  next.delete(toolCallId);

  return next;
};

const sanitizeInputChunk = (
  calls: ActiveCalls,
  chunk: Chunk,
  context: SanitizerContext,
): SanitizedChunk | undefined => {
  if (chunk.type === "tool-input-start" && chunk.toolName) {
    return [new Map(calls).set(chunk.toolCallId, chunk.toolName), chunk];
  }
  if (chunk.type === "tool-input-delta") {
    return [calls, { ...chunk, inputTextDelta: "" }];
  }
  if (chunk.type === "tool-input-available") {
    return [calls, { ...chunk, input: sanitizeInput(chunk.input, chunk.toolName, context) }];
  }
  if (chunk.type === "tool-input-error") {
    return [
      without(calls, chunk.toolCallId),
      {
        ...chunk,
        input: sanitizeInput(chunk.input, chunk.toolName, context),
        errorText: visibleRuntimeText(chunk.errorText, context.sensitiveValues),
      },
    ];
  }
};

const sanitizeOutputChunk = (
  calls: ActiveCalls,
  chunk: Chunk,
  toolName: string,
  context: SanitizerContext,
): SanitizedChunk => {
  if (chunk.type === "tool-output-available") {
    const output = SOURCE_FAITHFUL_TOOLS.has(toolName)
      ? sourceFaithfulUnknown(chunk.output, context)
      : redactUnknown(chunk.output, context);

    return [chunk.preliminary ? calls : without(calls, chunk.toolCallId), { ...chunk, output }];
  }
  if (chunk.type === "tool-output-error") {
    return [
      without(calls, chunk.toolCallId),
      { ...chunk, errorText: visibleRuntimeText(chunk.errorText, context.sensitiveValues) },
    ];
  }
  if (chunk.type === "tool-output-denied") {
    return [without(calls, chunk.toolCallId), chunk];
  }

  return [calls, chunk];
};

const sanitizeChunk = (
  calls: ActiveCalls,
  chunk: Chunk,
  context: SanitizerContext,
): SanitizedChunk => {
  if (chunk.type === "tool-input-start" && context.codingToolNames.has(chunk.toolName)) {
    return sanitizeInputChunk(calls, chunk, context) ?? [calls, chunk];
  }
  if (chunk.type === "tool-input-delta" && calls.has(chunk.toolCallId)) {
    return sanitizeInputChunk(calls, chunk, context) ?? [calls, chunk];
  }
  if (
    (chunk.type === "tool-input-available" || chunk.type === "tool-input-error") &&
    context.codingToolNames.has(chunk.toolName)
  ) {
    return sanitizeInputChunk(calls, chunk, context) ?? [calls, chunk];
  }
  if (!("toolCallId" in chunk)) return [calls, chunk];

  const toolName = calls.get(chunk.toolCallId);

  return toolName === undefined
    ? [calls, chunk]
    : sanitizeOutputChunk(calls, chunk, toolName, context);
};

export const sanitizeCodingUIStream = <E, R>(
  stream: Stream.Stream<Chunk, E, R>,
  codingToolNames: ReadonlySet<string>,
  sensitiveValues: ReadonlyArray<string> = [],
) => {
  const context: SanitizerContext = { codingToolNames, sensitiveValues };

  return stream.pipe(
    Stream.mapAccum(new Map<string, string>() as ActiveCalls, (calls, chunk) =>
      sanitizeChunk(calls, chunk, context),
    ),
  );
};

import type { ReasoningUIPart } from "ai";
import type {
  TranscriptItem,
  TranscriptItemPreview,
  TranscriptPart,
  TranscriptToolPayload,
  TranscriptToolState,
} from "#agentTranscript/types";
import { Array, Option, Predicate, Schema } from "effect";
import { DYNAMIC_TOOL_PART_TYPE, harnessToolName } from "#agentTranscript/harnessTools";
import { codingToolName, getReasoningHeading } from "#agentTranscript/parts";
import { codingToolPayload } from "#agentTranscript/previewCoding";
import { connectorToolPayload } from "#agentTranscript/previewConnectors";
import { PreviewText, truncatePreviewText } from "#agentTranscript/previewFields";
import { harnessToolPayload } from "#agentTranscript/previewHarness";

const DETAIL_EXEMPT_KEYS: ReadonlySet<string> = new Set([
  "providerMetadata",
  "callProviderMetadata",
  "resultProviderMetadata",
  "toolMetadata",
  "title",
]);

const TOOL_STATES = [
  "input-streaming",
  "input-available",
  "approval-requested",
  "approval-responded",
  "output-available",
  "output-error",
  "output-denied",
] as const satisfies ReadonlyArray<TranscriptToolState>;

const ToolPart = Schema.Struct({
  type: Schema.Union(
    Schema.TemplateLiteral("tool-", Schema.String),
    Schema.Literal(DYNAMIC_TOOL_PART_TYPE),
  ),
  toolName: Schema.optional(Schema.String),
  toolCallId: Schema.String,
  state: Schema.Literal(...TOOL_STATES),
  preliminary: Schema.optional(Schema.Boolean),
  providerExecuted: Schema.optional(Schema.Boolean),
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
  approval: Schema.optional(
    Schema.Struct({
      id: Schema.String,
      approved: Schema.optional(Schema.Boolean),
      reason: Schema.optional(PreviewText),
    }),
  ),
  errorText: Schema.optional(Schema.String),
  input: Schema.optional(Schema.Unknown),
  output: Schema.optional(Schema.Unknown),
});

const ReasoningTiming = Schema.Struct({
  state: Schema.optional(Schema.Literal("streaming", "done")),
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
});

const covers = (kept: unknown, source: unknown): boolean => {
  if (Array.isArray(source)) {
    return (
      Array.isArray(kept) &&
      kept.length === source.length &&
      Array.every(source, (value, index) => covers(kept[index], value))
    );
  }
  if (Predicate.isRecord(source)) {
    return (
      Predicate.isRecord(kept) &&
      Array.every(Object.entries(source), ([key, value]) => covers(kept[key], value))
    );
  }

  return kept === source;
};

const coversPart = (preview: unknown, part: unknown) =>
  Predicate.isRecord(preview) &&
  Predicate.isRecord(part) &&
  Array.every(
    Object.entries(part),
    ([key, value]) => DETAIL_EXEMPT_KEYS.has(key) || covers(preview[key], value),
  );

const hiddenPreview = (part: TranscriptPart): TranscriptItemPreview => ({
  type: part.type,
  hidden: true,
  hasDetail: true,
});

const reasoningPreview = (part: ReasoningUIPart): TranscriptItemPreview => {
  const started = part.text.trimStart();
  const lineEnd = started.indexOf("\n");
  const headed = getReasoningHeading(part.text) !== undefined;
  const heading = (lineEnd === -1 ? started : started.slice(0, lineEnd)).trim();
  const body = lineEnd === -1 ? "" : started.slice(lineEnd + 1);

  return {
    type: "reasoning",
    text: headed ? truncatePreviewText(heading) : "",
    ...Option.getOrElse(Schema.decodeUnknownOption(ReasoningTiming)(part), () => ({})),
    headed,
    empty: part.text.trim().length === 0,
    hasDetail: (headed ? body : started).trim().length > 0,
  };
};

const toolPreview = (part: TranscriptPart) =>
  Option.match(Schema.decodeUnknownOption(ToolPart)(part), {
    onNone: () => hiddenPreview(part),
    onSome: ({ input, output, errorText, ...fields }): TranscriptItemPreview => {
      const source = { state: fields.state, input, output, errorText };
      const payload = Option.match(codingToolName(part), {
        onSome: (name) => Option.some<TranscriptToolPayload>(codingToolPayload({ name, source })),
        onNone: () =>
          Option.orElse(connectorToolPayload({ ...source, type: fields.type }), () =>
            Option.flatMap(harnessToolName(fields), (name) => harnessToolPayload({ name, source })),
          ),
      });

      return Option.match(payload, {
        onNone: () => ({
          type: fields.type,
          ...(fields.toolName === undefined ? {} : { toolName: fields.toolName }),
          toolCallId: fields.toolCallId,
          state: fields.state,
          ...(errorText === undefined ? {} : { errorText: truncatePreviewText(errorText) }),
          hasDetail: true,
        }),
        onSome: (slim) => {
          const preview = { ...fields, ...slim, hasDetail: false };

          return { ...preview, hasDetail: !coversPart(preview, part) };
        },
      });
    },
  });

export const projectItemPreview = (item: TranscriptItem) => {
  const part = item.displayPart ?? item.part;

  if (item.hidden) return hiddenPreview(part);
  if (part.type === "reasoning") return reasoningPreview(part);

  return toolPreview(part);
};

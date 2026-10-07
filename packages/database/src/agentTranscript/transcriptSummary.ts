import type {
  TranscriptFold,
  TranscriptItem,
  TranscriptItemPreview,
  TranscriptLatestActivity,
  TranscriptPart,
  TranscriptSegment,
  TranscriptSummary,
} from "#agentTranscript/types";
import { Array, Option, pipe, Schema } from "effect";
import { assembleAssistantParts } from "#agentTranscript/assemble";
import { summarizeFacts } from "#agentTranscript/chainSummary";
import { isDynamicToolPart } from "#agentTranscript/harnessTools";
import { isMainAgentMessagePart } from "#agentTranscript/mainAgentMessage";
import {
  isChainPart,
  isToolPart,
  ReportProgressPart,
  TaskOutcomePart,
} from "#agentTranscript/parts";
import { projectItemPreview } from "#agentTranscript/preview";
import { truncatePreviewText } from "#agentTranscript/previewFields";
import { webSearchSourcesOf } from "#agentTranscript/webSearch";

const LAST_TEXT_MAX_LENGTH = 280;

const INLINE_ATTACHMENT_ID =
  /<(?:FileDownload\b[^>]*?\battachmentId|Video\b[^>]*?\bassetId)="([^"]+)"/gu;

const PendingClientToolPart = Schema.Struct({
  type: Schema.Literal("tool-multiChoice", "tool-createConnection"),
  toolCallId: Schema.String,
  state: Schema.Literal("input-available"),
  input: Schema.Unknown,
  output: Schema.optional(Schema.Undefined),
});

const SETTLED_TOOL_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const ExecuteOutputPart = Schema.Struct({
  type: Schema.Literal("tool-ExecuteConnectorTools"),
  state: Schema.Literal("output-available"),
  output: Schema.Struct({
    data: Schema.optional(
      Schema.NullishOr(
        Schema.Struct({
          results: Schema.optional(
            Schema.Array(Schema.Struct({ response: Schema.optional(Schema.Unknown) })),
          ),
        }),
      ),
    ),
  }),
});

const TextPart = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const OUTCOME_KINDS = { "tool-TaskComplete": "complete", "tool-TaskFailed": "failed" } as const;

const outcomeOf = (segment: TranscriptSegment) => {
  if (segment.kind !== "outcome") return Option.none();

  return Option.map(Schema.decodeUnknownOption(TaskOutcomePart)(segment.part), (part) => ({
    anchor: segment.anchor,
    kind: OUTCOME_KINDS[part.type],
    sentence: (part.type === "tool-TaskComplete" ? part.input.summary : part.input.reason).trim(),
  }));
};

const progressOf = (segment: TranscriptSegment) => {
  if (segment.kind !== "update") return Option.none();

  return Option.map(Schema.decodeUnknownOption(ReportProgressPart)(segment.part), ({ input }) => ({
    anchor: segment.anchor,
    update: input.update.trim(),
  }));
};

const isSettledActivityPart = (part: TranscriptPart) => {
  if (!isChainPart(part)) return false;
  if (part.type === "reasoning") return part.state !== "streaming";

  return (isToolPart(part) || isDynamicToolPart(part)) && SETTLED_TOOL_STATES.has(part.state);
};

const isActivityPreview = (
  preview: TranscriptItemPreview,
): preview is TranscriptLatestActivity["preview"] => !("hidden" in preview);

const activityOf = ({ partIndex, stepIndex, segmentAnchor, part }: TranscriptItem) =>
  pipe(
    Option.liftPredicate(part, isSettledActivityPart),
    Option.map((settled) =>
      projectItemPreview({ partIndex, stepIndex, segmentAnchor, hidden: false, part: settled }),
    ),
    Option.filter(isActivityPreview),
    Option.map((preview) => ({ partIndex, preview })),
  );

const textOf = (segment: TranscriptSegment) => {
  if (segment.kind !== "text" || isMainAgentMessagePart(segment.part)) return Option.none();

  return Option.map(Schema.decodeUnknownOption(TextPart)(segment.part), ({ text }) =>
    truncatePreviewText(text.trim(), LAST_TEXT_MAX_LENGTH),
  );
};

const persistedSegmentOf = (segment: TranscriptSegment, chainOrdinal: number) => {
  const { anchor, kind, complete, firstStepIndex, lastStepIndex } = segment;
  const fields = { anchor, kind, complete, firstStepIndex, lastStepIndex };

  if (segment.kind !== "chain") return { ...fields, summary: null };

  const { startedAt } = segment;

  return {
    ...fields,
    summary: { ...(startedAt === undefined ? {} : { startedAt }), chainOrdinal },
  };
};

const citationsOf = (parts: readonly TranscriptPart[]) => {
  const sources = Array.flatMap(parts, (part) =>
    pipe(
      Schema.decodeUnknownOption(ExecuteOutputPart)(part),
      Option.map(({ output }) =>
        pipe(
          output.data?.results ?? [],
          Array.flatMap(({ response }) => webSearchSourcesOf(response)),
          Array.dedupeWith((left, right) => left.url === right.url),
        ),
      ),
      Option.getOrElse(() => []),
    ),
  );

  return pipe(
    sources,
    Array.dedupeWith((left, right) => left.url === right.url),
    Array.map((first) =>
      Option.getOrElse(
        Array.findLast(sources, ({ url }) => url === first.url),
        () => first,
      ),
    ),
  );
};

const inlineAttachmentIdsOf = (parts: readonly TranscriptPart[]) =>
  pipe(
    parts,
    Array.filterMap((part) => Schema.decodeUnknownOption(TextPart)(part)),
    Array.flatMap(({ text }) =>
      Array.filterMap(Array.fromIterable(text.matchAll(INLINE_ATTACHMENT_ID)), ([, id]) =>
        Option.fromNullable(id),
      ),
    ),
    Array.dedupe,
  );

export interface SummarizeTranscriptOptions {
  fold: TranscriptFold;
}

export const summarizeTranscript = ({ fold }: SummarizeTranscriptOptions): TranscriptSummary => {
  const parts = assembleAssistantParts(fold);
  const chainCount = Array.filter(fold.segments, ({ kind }) => kind === "chain").length;

  return {
    partCount: fold.partCount,
    stepCount: fold.stepCount,
    lastSegment: pipe(
      Array.last(fold.segments),
      Option.map((segment) => persistedSegmentOf(segment, chainCount - 1)),
      Option.getOrNull,
    ),
    chainCount,
    facts: summarizeFacts(fold.items),
    lastText: Option.getOrNull(Array.findLast(fold.segments, textOf)),
    pendingClientTools: Array.filterMap(fold.items, ({ part }) =>
      Option.map(
        Schema.decodeUnknownOption(PendingClientToolPart)(part),
        ({ toolCallId, type, input }) => ({ toolCallId, type, input }),
      ),
    ),
    outcome: Option.getOrNull(Array.findLast(fold.segments, outcomeOf)),
    latestProgress: Option.getOrNull(Array.findLast(fold.segments, progressOf)),
    latestActivity: Option.getOrNull(Array.findLast(fold.items, activityOf)),
    citations: citationsOf(parts),
    inlineAttachmentIds: inlineAttachmentIdsOf(parts),
    fileChangeFingerprints: fold.boundary.fileChangeFingerprints,
  };
};

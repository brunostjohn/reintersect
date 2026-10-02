import type {
  TranscriptChainSegment,
  TranscriptChainSummary,
  TranscriptItem,
  TranscriptPart,
  TranscriptTiming,
} from "#agentTranscript/types";
import { Array, Option, pipe, Schema } from "effect";

const ExecutePart = Schema.Struct({
  type: Schema.Literal("tool-ExecuteConnectorTools"),
  state: Schema.String,
  input: Schema.optional(
    Schema.Struct({
      tools: Schema.optional(
        Schema.Array(
          Schema.NullishOr(
            Schema.Struct({ tool_slug: Schema.optional(Schema.NullishOr(Schema.String)) }),
          ),
        ),
      ),
    }),
  ),
});

const ConnectedPart = Schema.Struct({
  type: Schema.Literal("tool-createConnection"),
  state: Schema.Literal("output-available"),
  output: Schema.Struct({ outcome: Schema.Literal("connected"), toolkitSlug: Schema.String }),
});

const AnsweredPart = Schema.Struct({
  type: Schema.Literal("tool-multiChoice"),
  state: Schema.Literal("output-available"),
  output: Schema.Struct({ answers: Schema.Array(Schema.Unknown) }),
});

const SUBAGENT_PART_TYPES: ReadonlySet<string> = new Set(["tool-Agent", "tool-Task"]);

const WEB_SEARCH_PART_TYPE = "tool-webSearch";

const toolSlugsOf = (part: TranscriptPart) =>
  pipe(
    Schema.decodeUnknownOption(ExecutePart)(part),
    Option.filter(({ state }) => state !== "input-streaming"),
    Option.map(({ input }) =>
      Array.filterMap(input?.tools ?? [], (tool) => Option.fromNullable(tool?.tool_slug)),
    ),
    Option.getOrElse(() => []),
  );

interface ChainTimingOptions {
  segment: TranscriptChainSegment;
  timing: TranscriptTiming | undefined;
}

const chainTiming = ({ segment, timing }: ChainTimingOptions) => {
  const steps = Array.take(
    Array.drop(timing?.steps ?? [], segment.firstStepIndex),
    segment.lastStepIndex - segment.firstStepIndex + 1,
  );
  const closedMs = Array.reduce(
    steps,
    0,
    (total, { startedAt, finishedAt = startedAt }) => total + Math.max(0, finishedAt - startedAt),
  );
  const lastFinishedAt = pipe(
    Array.last(steps),
    Option.flatMapNullable(({ startedAt, finishedAt }) =>
      finishedAt !== undefined && finishedAt > startedAt ? finishedAt : undefined,
    ),
  );
  const openedAt = pipe(
    Array.head(steps),
    Option.map(({ startedAt }) => startedAt),
    Option.orElse(() => Option.fromNullable(segment.startedAt)),
  );

  if (closedMs > 0) return { openedAt, durationMs: closedMs, closedAt: lastFinishedAt };
  if (segment.startedAt === undefined || timing?.finishedAt === undefined) {
    return { openedAt, durationMs: 0, closedAt: Option.none<number>() };
  }

  return {
    openedAt,
    durationMs: Math.max(0, timing.finishedAt - segment.startedAt),
    closedAt: Option.some(timing.finishedAt),
  };
};

const visiblePartsOf = (items: readonly TranscriptItem[]) =>
  pipe(
    items,
    Array.filter(({ hidden }) => !hidden),
    Array.map(({ part, displayPart }) => displayPart ?? part),
  );

export const summarizeFacts = (items: readonly TranscriptItem[]) => {
  const parts = visiblePartsOf(items);
  const toolSlugs = Array.flatMap(parts, toolSlugsOf);
  const subagentCount = Array.filter(parts, ({ type }) => SUBAGENT_PART_TYPES.has(type)).length;
  const webSearchCount = Array.filter(parts, ({ type }) => type === WEB_SEARCH_PART_TYPE).length;

  return {
    toolCalls: Array.map(Array.dedupe(toolSlugs), (slug) => ({
      slug,
      count: Array.filter(toolSlugs, (called) => called === slug).length,
    })),
    connectedSlugs: pipe(
      Array.filterMap(parts, (part) =>
        Option.map(
          Schema.decodeUnknownOption(ConnectedPart)(part),
          ({ output }) => output.toolkitSlug,
        ),
      ),
      Array.dedupe,
    ),
    questionCount: Array.reduce(parts, 0, (total, part) =>
      Option.match(Schema.decodeUnknownOption(AnsweredPart)(part), {
        onNone: () => total,
        onSome: ({ output }) => total + output.answers.length,
      }),
    ),
    ...(subagentCount > 0 ? { subagentCount } : {}),
    ...(webSearchCount > 0 ? { webSearchCount } : {}),
  };
};

export interface SummarizeChainOptions {
  segment: TranscriptChainSegment;
  items: readonly TranscriptItem[];
  timing: TranscriptTiming | undefined;
  chainOrdinal: number;
}

export const summarizeChain = ({
  segment,
  items,
  timing,
  chainOrdinal,
}: SummarizeChainOptions): TranscriptChainSummary => {
  const chainItems = Array.filter(items, ({ segmentAnchor }) => segmentAnchor === segment.anchor);
  const { openedAt, durationMs, closedAt } = chainTiming({ segment, timing });

  return {
    complete: segment.complete,
    ...Option.match(openedAt, { onNone: () => ({}), onSome: (startedAt) => ({ startedAt }) }),
    ...Option.match(closedAt, { onNone: () => ({}), onSome: (finishedAt) => ({ finishedAt }) }),
    ...(durationMs > 0 ? { durationMs } : {}),
    firstStepIndex: segment.firstStepIndex,
    lastStepIndex: segment.lastStepIndex,
    chainOrdinal,
    itemCount: visiblePartsOf(chainItems).length,
    ...summarizeFacts(chainItems),
  };
};

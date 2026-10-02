import type { LanguageModelUsage, TextStreamPart, ToolSet } from "ai";
import type {
  AgentMessageTiming,
  AgentMessageUsage,
  AgentToolTiming,
  AgentUIMessage,
  Metadata,
} from "#exports/ai/index";
import { Array, Clock, Effect, Match, Option, pipe, Record, Ref } from "effect";

export interface MessageStreamMetadata {
  timing: AgentMessageTiming;
  usage?: AgentMessageUsage;
}

interface RecordStreamTimingOptions {
  part: TextStreamPart<ToolSet>;
  meta: Ref.Ref<MessageStreamMetadata>;
  segmentReset?: Ref.Ref<boolean>;
}

const openStep = (current: AgentMessageTiming, startedAt: number): AgentMessageTiming => ({
  ...current,
  steps: Array.append(current.steps, { startedAt, finishedAt: startedAt }),
});

const closeStep = (current: AgentMessageTiming, finishedAt: number): AgentMessageTiming => ({
  ...current,
  steps: Array.modify(current.steps, current.steps.length - 1, (step) => ({
    ...step,
    finishedAt,
  })),
});

type ToolTimingTransition = (
  timing: AgentMessageTiming,
  at: number,
) => Option.Option<AgentMessageTiming>;

const withTool = (
  timing: AgentMessageTiming,
  toolCallId: string,
  tool: AgentToolTiming,
): AgentMessageTiming => ({
  ...timing,
  tools: Record.set(timing.tools ?? {}, toolCallId, tool),
});

const openTool =
  (toolCallId: string): ToolTimingTransition =>
  (timing, startedAt) =>
    Option.match(Record.get(timing.tools ?? {}, toolCallId), {
      onNone: () => Option.some(withTool(timing, toolCallId, { startedAt })),
      onSome: () => Option.none(),
    });

const closeTool =
  (toolCallId: string): ToolTimingTransition =>
  (timing, finishedAt) =>
    pipe(
      Record.get(timing.tools ?? {}, toolCallId),
      Option.filter((tool) => tool.finishedAt === undefined),
      Option.map((tool) => withTool(timing, toolCallId, { ...tool, finishedAt })),
    );

const toolTimingTransition = Match.type<TextStreamPart<ToolSet>>().pipe(
  Match.when({ type: "tool-input-start" }, ({ id }) => Option.some(openTool(id))),
  Match.when({ type: "tool-call" }, ({ toolCallId }) => Option.some(openTool(toolCallId))),
  Match.when({ type: "tool-result", preliminary: true }, () => Option.none<ToolTimingTransition>()),
  Match.when(
    { type: Match.is("tool-result", "tool-error", "tool-output-denied") },
    ({ toolCallId }) => Option.some(closeTool(toolCallId)),
  ),
  Match.orElse(() => Option.none<ToolTimingTransition>()),
);

const toUsage = (usage: LanguageModelUsage): AgentMessageUsage => ({
  inputTokens: usage.inputTokens,
  outputTokens: usage.outputTokens,
  totalTokens: usage.totalTokens,
});

const asMetadata = ({ timing, usage }: MessageStreamMetadata): Metadata => ({
  timing,
  usage,
});

export const makeMessageTiming = Effect.fn("ai.makeMessageTiming")(function* (
  originalMessages: readonly AgentUIMessage[],
  requestedStartedAt?: number,
) {
  const pickedUpAt = yield* Clock.currentTimeMillis;

  const continued = pipe(
    Array.last(originalMessages),
    Option.filter((message) => message.role === "assistant"),
    Option.flatMapNullable((message) => message.metadata),
  );

  return yield* Ref.make<MessageStreamMetadata>({
    timing: pipe(
      continued,
      Option.flatMapNullable((metadata) => metadata.timing),
      Option.getOrElse(() => ({ startedAt: requestedStartedAt ?? pickedUpAt, steps: [] })),
    ),
    usage: pipe(
      continued,
      Option.flatMapNullable((metadata) => metadata.usage),
      Option.getOrUndefined,
    ),
  });
});

const recordToolTiming = Effect.fnUntraced(function* (
  meta: Ref.Ref<MessageStreamMetadata>,
  transition: ToolTimingTransition,
) {
  const at = yield* Clock.currentTimeMillis;

  const recorded = yield* Ref.modify(meta, (current) => {
    const next = Option.map(
      transition(current.timing, at),
      (timing): MessageStreamMetadata => ({ ...current, timing }),
    );

    return [next, Option.getOrElse(next, () => current)] as const;
  });

  return Option.getOrUndefined(Option.map(recorded, asMetadata));
});

export const recordStreamTiming = Effect.fnUntraced(function* ({
  part,
  meta,
  segmentReset,
}: RecordStreamTimingOptions) {
  if (part.type === "start") return asMetadata(yield* Ref.get(meta));

  if (part.type === "start-step") {
    const startedAt = yield* Clock.currentTimeMillis;
    const resetForNewSegment =
      segmentReset !== undefined && (yield* Ref.getAndSet(segmentReset, false));

    if (resetForNewSegment) {
      return asMetadata(
        yield* Ref.updateAndGet(meta, () => ({
          timing: { startedAt, steps: [{ startedAt, finishedAt: startedAt }] },
          usage: undefined,
        })),
      );
    }

    return asMetadata(
      yield* Ref.updateAndGet(meta, (current) => ({
        ...current,
        timing: openStep(
          current.timing,
          Array.isEmptyReadonlyArray(current.timing.steps) ? current.timing.startedAt : startedAt,
        ),
      })),
    );
  }

  if (part.type === "finish-step") {
    const finishedAt = yield* Clock.currentTimeMillis;

    return asMetadata(
      yield* Ref.updateAndGet(meta, (current) => ({
        timing: closeStep(current.timing, finishedAt),
        usage: toUsage(part.usage),
      })),
    );
  }

  if (part.type === "finish") {
    const finishedAt = yield* Clock.currentTimeMillis;

    return asMetadata(
      yield* Ref.updateAndGet(meta, (current) => ({
        ...current,
        timing: { ...current.timing, finishedAt },
      })),
    );
  }

  const toolTransition = toolTimingTransition(part);

  if (Option.isSome(toolTransition)) return yield* recordToolTiming(meta, toolTransition.value);
});

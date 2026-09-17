import type { LanguageModelUsage, TextStreamPart, ToolSet } from "ai";
import type {
  AgentMessageTiming,
  AgentMessageUsage,
  AgentUIMessage,
  Metadata,
} from "#exports/ai/index";
import { Array, Clock, Effect, Option, pipe, Ref } from "effect";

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
});

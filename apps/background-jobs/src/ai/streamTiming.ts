import type { TextStreamPart, ToolSet } from "ai";
import type { AgentMessageTiming, AgentUIMessage, Metadata } from "#exports/ai/index";
import { Array, Clock, Effect, Option, pipe, Ref } from "effect";

interface RecordStreamTimingOptions {
  part: TextStreamPart<ToolSet>;
  timing: Ref.Ref<AgentMessageTiming>;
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

export const makeMessageTiming = Effect.fn("ai.makeMessageTiming")(function* (
  originalMessages: readonly AgentUIMessage[],
  requestedStartedAt?: number,
) {
  const pickedUpAt = yield* Clock.currentTimeMillis;

  const continued = pipe(
    Array.last(originalMessages),
    Option.filter((message) => message.role === "assistant"),
    Option.flatMapNullable((message) => message.metadata?.timing),
  );

  return yield* Ref.make<AgentMessageTiming>(
    Option.getOrElse(continued, () => ({
      startedAt: requestedStartedAt ?? pickedUpAt,
      steps: [],
    })),
  );
});

export const recordStreamTiming = Effect.fnUntraced(function* ({
  part,
  timing,
}: RecordStreamTimingOptions) {
  if (part.type === "start") return { timing: yield* Ref.get(timing) } satisfies Metadata;

  if (part.type === "start-step") {
    const startedAt = yield* Clock.currentTimeMillis;

    return {
      timing: yield* Ref.updateAndGet(timing, (current) =>
        openStep(
          current,
          Array.isEmptyReadonlyArray(current.steps) ? current.startedAt : startedAt,
        ),
      ),
    } satisfies Metadata;
  }

  if (part.type === "finish-step") {
    const finishedAt = yield* Clock.currentTimeMillis;

    return {
      timing: yield* Ref.updateAndGet(timing, (current) => closeStep(current, finishedAt)),
    } satisfies Metadata;
  }

  if (part.type === "finish") {
    const finishedAt = yield* Clock.currentTimeMillis;

    return {
      timing: yield* Ref.updateAndGet(timing, (current) => ({ ...current, finishedAt })),
    } satisfies Metadata;
  }
});

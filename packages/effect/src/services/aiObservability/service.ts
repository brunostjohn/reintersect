import type { EventMessage } from "posthog-node";
import type {
  AiObservabilitySettings,
  AiTraceContext,
  AiTraceInit,
  CaptureEmbeddingOptions,
  CaptureGenerationOptions,
  CaptureSpanOptions,
  CaptureTraceOptions,
  WithSpanOptions,
} from "#services/aiObservability/types";
import { createId } from "@paralleldrive/cuid2";
import { Clock, Effect, Exit, FiberRef, Option, Ref } from "effect";
import { dual } from "effect/Function";
import { aiObservabilitySettings, isFixtureGeneration } from "#services/aiObservability/config";
import {
  AiPrivacyMode,
  CurrentAiTrace,
  childTraceContext,
  currentAiTrace,
  makeAiTraceContext,
} from "#services/aiObservability/context";
import {
  buildEmbeddingEvent,
  buildGenerationEvent,
  buildSpanEvent,
  buildTraceEvent,
} from "#services/aiObservability/events";
import { outcomeFromExit } from "#services/aiObservability/outcome";
import { PosthogService } from "#services/posthog/index";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";

const STANDALONE_TRACE_NAME = "standalone";

export type SendAiEvent = (event: EventMessage) => Effect.Effect<void>;

interface MakeAiObservabilityOptions {
  readonly settings: AiObservabilitySettings;
  readonly send: SendAiEvent;
}

export const makeAiObservability = ({ settings, send }: MakeAiObservabilityOptions) => {
  const standaloneTrace = makeAiTraceContext({
    name: STANDALONE_TRACE_NAME,
    defaultSource: settings.source,
  });

  const captureSettings = Effect.map(
    FiberRef.get(AiPrivacyMode),
    (privacyMode): AiObservabilitySettings =>
      privacyMode ? { ...settings, privacyMode } : settings,
  );

  const resolveTrace = (explicit: AiTraceContext | undefined) =>
    explicit === undefined
      ? currentAiTrace.pipe(
          Effect.flatMap(Option.match({ onNone: () => standaloneTrace, onSome: Effect.succeed })),
        )
      : Effect.succeed(explicit);

  const captureGeneration = Effect.fn("aiObservability.captureGeneration")(function* (
    options: CaptureGenerationOptions,
  ) {
    if (isFixtureGeneration(options) || options.model.length === 0) return;

    const trace = yield* resolveTrace(options.trace);
    if (!trace.enabled) return;

    yield* send(buildGenerationEvent({ options, trace, settings: yield* captureSettings }));
  });

  const captureEmbedding = Effect.fn("aiObservability.captureEmbedding")(function* (
    options: CaptureEmbeddingOptions,
  ) {
    if (isFixtureGeneration({ model: options.model }) || options.model.length === 0) return;

    const trace = yield* resolveTrace(options.trace);
    if (!trace.enabled) return;

    yield* send(buildEmbeddingEvent({ options, trace, settings: yield* captureSettings }));
  });

  const captureSpan = Effect.fn("aiObservability.captureSpan")(function* (
    options: CaptureSpanOptions,
  ) {
    const ambient = yield* currentAiTrace;
    const trace = options.trace ?? Option.getOrUndefined(ambient);
    if (trace === undefined) {
      yield* Effect.logDebug("AI observability span captured outside a trace", {
        name: options.name,
      });
      return;
    }
    if (!trace.enabled) return;

    yield* send(buildSpanEvent({ options, trace, settings: yield* captureSettings }));
  });

  const captureTrace = Effect.fn("aiObservability.captureTrace")(function* (
    options: CaptureTraceOptions,
  ) {
    if (!options.trace.enabled) return;

    yield* send(buildTraceEvent({ options, settings: yield* captureSettings }));
  });

  const withTrace =
    (init: AiTraceInit) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, Exclude<R, CurrentAiTrace>> =>
      Effect.acquireUseRelease(
        makeAiTraceContext({ ...init, defaultSource: settings.source }),
        (trace) => Effect.provideService(effect, CurrentAiTrace, trace),
        (trace, exit) =>
          Effect.gen(function* () {
            const endedAt = yield* Clock.currentTimeMillis;
            const recorded = Option.getOrUndefined(yield* Ref.get(trace.outputState));
            const outcome = outcomeFromExit(exit);

            yield* captureTrace({
              trace,
              input: init.input,
              output: recorded?.output,
              latencyMs: endedAt - trace.startedAt,
              error: outcome.error ?? recorded?.error,
              cancelled: outcome.cancelled,
            });
          }),
      );

  const openSpan = (spanId: string | undefined) =>
    Effect.map(Clock.currentTimeMillis, (startedAt) => ({
      startedAt,
      spanId: spanId ?? createId(),
    }));

  const withSpan =
    <A>(options: WithSpanOptions<A>) =>
    <E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
      currentAiTrace.pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => effect,
            onSome: (trace) =>
              Effect.acquireUseRelease(
                openSpan(options.spanId),
                (span) =>
                  Effect.provideService(
                    effect,
                    CurrentAiTrace,
                    childTraceContext(trace, span.spanId),
                  ),
                (span, exit) =>
                  Effect.gen(function* () {
                    const endedAt = yield* Clock.currentTimeMillis;

                    yield* captureSpan({
                      trace,
                      spanId: span.spanId,
                      parentId: trace.parentId,
                      name: options.name,
                      input: options.input,
                      output: Exit.match(exit, {
                        onSuccess: (value) => options.output?.(value),
                        onFailure: (cause) => options.failureOutput?.(cause),
                      }),
                      latencyMs: endedAt - span.startedAt,
                      startedAt: span.startedAt,
                      properties: options.properties,
                      ...outcomeFromExit(exit),
                    });
                  }),
              ),
          }),
        ),
      );

  return {
    settings,
    captureGeneration,
    captureEmbedding,
    captureSpan,
    captureTrace,
    withTrace,
    withSpan,
  };
};

const liveSend =
  (posthog: PosthogService): SendAiEvent =>
  (event) =>
    (event.event === "$ai_generation" ? posthog.captureAi(event) : posthog.capture(event)).pipe(
      Effect.asVoid,
      Effect.tapErrorCause(() => Effect.annotateCurrentSpan("posthog.ai.capture_failed", true)),
      logAndIgnoreFailure({
        label: "AI observability capture failed",
        context: { event: event.event },
      }),
      Effect.withSpan("aiObservability.send", {
        attributes: {
          "posthog.ai.event": event.event,
          "posthog.ai.trace_id": event.properties?.$ai_trace_id,
        },
      }),
    );

export class AiObservability extends Effect.Service<AiObservability>()(
  "@reintersect/effect/aiObservability/AiObservability",
  {
    effect: Effect.gen(function* () {
      const posthog = yield* PosthogService;
      const settings = yield* aiObservabilitySettings;

      return makeAiObservability({ settings, send: liveSend(posthog) });
    }),
  },
) {}

export interface WithAiTrace {
  (
    init: AiTraceInit,
  ): <A, E, R>(
    effect: Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, Exclude<R, CurrentAiTrace> | AiObservability>;
  <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    init: AiTraceInit,
  ): Effect.Effect<A, E, Exclude<R, CurrentAiTrace> | AiObservability>;
}

export const withAiTrace: WithAiTrace = dual(
  2,
  <A, E, R>(effect: Effect.Effect<A, E, R>, init: AiTraceInit) =>
    Effect.flatMap(AiObservability, (observability) => observability.withTrace(init)(effect)),
);

export interface WithAiSpan {
  <A>(
    options: WithSpanOptions<A>,
  ): <E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R | AiObservability>;
  <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    options: WithSpanOptions<A>,
  ): Effect.Effect<A, E, R | AiObservability>;
}

export const withAiSpan: WithAiSpan = dual(
  2,
  <A, E, R>(effect: Effect.Effect<A, E, R>, options: WithSpanOptions<A>) =>
    Effect.flatMap(AiObservability, (observability) => observability.withSpan(options)(effect)),
);

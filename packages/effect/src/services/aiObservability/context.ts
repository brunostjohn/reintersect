import type {
  AiCaptureError,
  AiEventSource,
  AiTraceContext,
  AiTraceInit,
  AiTraceOutput,
} from "#services/aiObservability/types";
import { createId } from "@paralleldrive/cuid2";
import { Clock, Context, Effect, FiberRef, Option, Ref } from "effect";

export class CurrentAiTrace extends Context.Tag(
  "@reintersect/effect/aiObservability/CurrentAiTrace",
)<CurrentAiTrace, AiTraceContext>() {}

export const currentAiTrace = Effect.serviceOption(CurrentAiTrace);

export const AiPrivacyMode = FiberRef.unsafeMake(false);

interface MakeAiTraceContextOptions extends AiTraceInit {
  readonly defaultSource: AiEventSource;
}

export const makeAiTraceContext = Effect.fn("aiObservability.makeTraceContext")(function* (
  init: MakeAiTraceContextOptions,
) {
  const now = yield* Clock.currentTimeMillis;
  const outputState = yield* Ref.make(Option.none<AiTraceOutput>());

  const context: AiTraceContext = {
    traceId: init.traceId ?? createId(),
    name: init.name,
    enabled: init.enabled ?? true,
    distinctId: init.distinctId,
    groups: init.groups ?? {},
    sessionId: init.sessionId,
    replaySessionId: init.replaySessionId,
    properties: init.properties ?? {},
    source: init.source ?? init.defaultSource,
    startedAt: init.startedAt ?? now,
    input: init.input,
    outputState,
  };

  return context;
});

export const childTraceContext = (trace: AiTraceContext, parentId: string): AiTraceContext => ({
  ...trace,
  parentId,
});

interface SetAiTraceOutputOptions {
  readonly error?: AiCaptureError | undefined;
}

export const setAiTraceOutput = (output: unknown, options: SetAiTraceOutputOptions = {}) =>
  currentAiTrace.pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (trace) =>
          Ref.set(trace.outputState, Option.some({ output, error: options.error })),
      }),
    ),
  );

export const provideAiTrace =
  (trace: AiTraceContext) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, CurrentAiTrace, trace);

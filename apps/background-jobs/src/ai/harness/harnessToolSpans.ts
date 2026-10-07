import type { Context, ToolExecuteFunction } from "@ai-sdk/provider-utils";
import type { AiOutcome } from "@reintersect/effect/services";
import type { ToolSet } from "ai";
import type { HarnessStreamPart } from "./harnessStream";
import { isConnectorToolName } from "@reintersect/effect/schema";
import { AiObservability, redactedCaptureError } from "@reintersect/effect/services";
import {
  Cause,
  Clock,
  Effect,
  Exit,
  HashMap,
  identity,
  Match,
  Option,
  Predicate,
  pipe,
  Record,
  Ref,
  Runtime,
  Schema,
  Stream,
} from "effect";

type HarnessTool = ToolSet[string];

type HarnessToolExecute = ToolExecuteFunction<unknown, unknown, Context>;

interface ToolSpan {
  readonly name: string;
  readonly toolCallId: string;
  readonly startedAt: number;
  readonly source: "host" | "builtin";
}

interface CaptureToolSpanOptions {
  readonly observability: AiObservability;
  readonly span: ToolSpan;
  readonly outcome: AiOutcome;
}

const ErrorText = Schema.Struct({ message: Schema.String });

const EncodedToolFailure = Schema.parseJson(
  Schema.Struct({
    error: Schema.Struct({ _tag: Schema.String, message: Schema.optional(Schema.String) }),
  }),
);

const hostToolError = (error: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ErrorText)(error),
    Option.flatMap(({ message }) => Schema.decodeUnknownOption(EncodedToolFailure)(message)),
    Option.match({
      onNone: () => redactedCaptureError(error),
      onSome: ({ error: failure }) =>
        redactedCaptureError({ _tag: failure._tag, message: failure.message ?? failure._tag }),
    }),
  );

class HostToolRejected extends Schema.TaggedError<HostToolRejected>()("HostToolRejected", {
  rejection: Schema.Defect,
}) {}

const toolRejection = (cause: Cause.Cause<HostToolRejected>) =>
  Option.match(Cause.failureOption(cause), {
    onNone: () => Cause.originalError(Cause.squash(cause)),
    onSome: ({ rejection }) => rejection,
  });

const hostToolOutcome = (exit: Exit.Exit<unknown, HostToolRejected>, aborted: boolean): AiOutcome =>
  Exit.match(exit, {
    onSuccess: () => ({}),
    onFailure: (cause) =>
      aborted || Cause.isInterruptedOnly(cause)
        ? { cancelled: true }
        : { error: hostToolError(toolRejection(cause)) },
  });

const captureToolSpan = ({ observability, span, outcome }: CaptureToolSpanOptions) =>
  Effect.flatMap(Clock.currentTimeMillis, (endedAt) =>
    observability.captureSpan({
      name: span.name,
      spanId: span.toolCallId,
      startedAt: span.startedAt,
      latencyMs: endedAt - span.startedAt,
      properties: {
        tool_source: span.source,
        tool_connector: isConnectorToolName(span.name),
      },
      ...outcome,
    }),
  );

const isAsyncIterable = (value: unknown): value is AsyncIterable<unknown> =>
  Predicate.hasProperty(value, Symbol.asyncIterator);

export const spanHarnessHostTools = Effect.fn("ai.harness.spanHostTools")(function* (
  tools: ToolSet,
) {
  const live = yield* Effect.serviceOption(AiObservability);
  const runtime = yield* Effect.runtime<never>();

  if (Option.isNone(live)) return tools;

  const observability = live.value;

  const settle =
    (span: ToolSpan, aborted: () => boolean) => (exit: Exit.Exit<unknown, HostToolRejected>) =>
      captureToolSpan({ observability, span, outcome: hostToolOutcome(exit, aborted()) });

  const spanned =
    (name: string, execute: HarnessToolExecute): HarnessToolExecute =>
    (input, options) => {
      const span: ToolSpan = {
        name,
        toolCallId: options.toolCallId,
        startedAt: Runtime.runSync(runtime)(Clock.currentTimeMillis),
        source: "host",
      };
      const aborted = () => options.abortSignal?.aborted === true;
      const result = execute(input, options);

      if (isAsyncIterable(result))
        return Stream.fromAsyncIterable(
          result,
          (rejection) => new HostToolRejected({ rejection }),
        ).pipe(
          Stream.ensuringWith(settle(span, aborted)),
          Stream.mapErrorCause(Cause.map(({ rejection }) => rejection)),
          Stream.toAsyncIterableRuntime(runtime),
        );

      return Runtime.runPromiseExit(runtime)(
        Effect.tryPromise({
          try: () => Promise.resolve(result),
          catch: (rejection) => new HostToolRejected({ rejection }),
        }).pipe(Effect.onExit(settle(span, aborted))),
      ).then(
        Exit.match({
          onFailure: (cause) => Promise.reject(toolRejection(cause)),
          onSuccess: identity,
        }),
      );
    };

  return Record.map(tools, (candidate, name): HarnessTool => {
    if (candidate.type === "provider" || candidate.execute === undefined) return candidate;

    return { ...candidate, execute: spanned(name, candidate.execute) };
  });
});

export const observeHarnessBuiltinToolSpans = <E, R>(
  stream: Stream.Stream<HarnessStreamPart, E, R>,
) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const live = yield* Effect.serviceOption(AiObservability);
      const open = yield* Ref.make(HashMap.empty<string, ToolSpan>());

      if (Option.isNone(live)) return stream;

      const observability = live.value;

      const start = (name: string, toolCallId: string) =>
        Effect.flatMap(Clock.currentTimeMillis, (startedAt) => {
          const span: ToolSpan = { name, toolCallId, startedAt, source: "builtin" };

          return Ref.update(open, HashMap.set(toolCallId, span));
        });

      const settle = (toolCallId: string, outcome: AiOutcome) =>
        Ref.modify(open, (spans) => [
          HashMap.get(spans, toolCallId),
          HashMap.remove(spans, toolCallId),
        ]).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (span) => captureToolSpan({ observability, span, outcome }),
            }),
          ),
        );

      const observe = (part: HarnessStreamPart) =>
        Match.value(part).pipe(
          Match.when({ type: "tool-call", providerExecuted: true }, (call) =>
            start(call.toolName, call.toolCallId),
          ),
          Match.when({ type: "tool-result" }, (result) =>
            Effect.unless(settle(result.toolCallId, {}), () => result.preliminary === true),
          ),
          Match.when({ type: "tool-error" }, (failure) =>
            settle(failure.toolCallId, { error: redactedCaptureError(failure.error) }),
          ),
          Match.orElse(() => Effect.void),
        );

      return Stream.tap(stream, observe);
    }),
  );

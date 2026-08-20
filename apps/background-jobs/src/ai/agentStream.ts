import type { ModelProvider } from "@reintersect/database";
import type { InferUIMessageChunk, UIMessageStreamWriter } from "ai";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import {
  checkForAIErrorAndReturnTheRightCause,
  classifyGenerationCause,
  isRetryableProviderFailure,
  providerFailureRetryDelay,
} from "@reintersect/effect/ai";
import {
  AIProviderCause,
  AiGenerationError,
  AiMessageStreamOpaqueCause,
} from "@reintersect/effect/errors";
import { RetryError } from "ai";
import { Clock, Duration, Effect, Option, Ref, Schedule, Schema, type Scope, Stream } from "effect";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";
import { internalAgentError, toAgentErrorData } from "./agentError";

export const AGENT_STREAM_MAX_RETRIES = 3;

const RETRY_BASE = Duration.millis(500);
const RETRY_CAP = Duration.seconds(8);

const PRE_CONTENT_CHUNK_TYPES = new Set<string>(["start", "start-step", "message-metadata"]);

class AgentStreamAttemptFailure extends Schema.TaggedError<AgentStreamAttemptFailure>()(
  "AgentStreamAttemptFailure",
  {
    retryable: Schema.Boolean,
    attempt: Schema.Number,
    providerCause: Schema.OptionFromSelf(AIProviderCause),
  },
) {}

const providerDelaySchedule = Schedule.identity<AgentStreamAttemptFailure>().pipe(
  Schedule.addDelay(({ providerCause }) =>
    providerCause.pipe(
      Option.flatMap(providerFailureRetryDelay),
      Option.getOrElse(() => Duration.zero),
    ),
  ),
);

const RETRY_SCHEDULE = Schedule.exponential(RETRY_BASE).pipe(
  Schedule.union(Schedule.spaced(RETRY_CAP)),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(AGENT_STREAM_MAX_RETRIES)),
  Schedule.intersect(providerDelaySchedule),
);

interface ProviderErrorPart {
  readonly type: "error";
  readonly error: unknown;
}

const isProviderErrorPart = <PART extends { readonly type: string }>(
  part: PART,
): part is PART & ProviderErrorPart => part.type === "error";

const providerErrorPartFailure = (error: unknown) => {
  const unwrapped = RetryError.isInstance(error) ? error.lastError : error;

  return new AiGenerationError({
    cause: checkForAIErrorAndReturnTheRightCause(
      unwrapped,
      new AiMessageStreamOpaqueCause({
        message: "The provider stream carried an error part",
        originalError: Option.some(unwrapped),
      }),
    ),
  });
};

export const failOnProviderErrorParts = <PART extends { readonly type: string }>(
  stream: Stream.Stream<PART, AiGenerationError>,
) =>
  Stream.mapEffect(stream, (part) =>
    isProviderErrorPart(part)
      ? Effect.fail(providerErrorPartFailure(part.error))
      : Effect.succeed(part),
  );

export interface RunAgentStreamOptions {
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly provider: ModelProvider;
  readonly openStream: Effect.Effect<
    Stream.Stream<InferUIMessageChunk<AgentUIMessage>, AiGenerationError>,
    AiGenerationError,
    Scope.Scope
  >;
}

const writeErrorPart = (writer: UIMessageStreamWriter<AgentUIMessage>, data: AgentErrorData) =>
  Effect.sync(() => writer.write({ type: "data-agentError", id: AGENT_ERROR_PART_ID, data }));

export const runAgentStream = Effect.fn("ai.runAgentStream")(function* ({
  writer,
  provider,
  openStream,
}: RunAgentStreamOptions) {
  const emitted = yield* Ref.make(false);
  const attempts = yield* Ref.make(0);
  const lastCause = yield* Ref.make(Option.none<AIProviderCause>());

  const attempt = Effect.gen(function* () {
    const stream = yield* openStream;

    yield* Stream.runForEach(stream, (chunk) =>
      Effect.sync(() => writer.write(chunk)).pipe(
        Effect.zipRight(
          Effect.when(Ref.set(emitted, true), () => !PRE_CONTENT_CHUNK_TYPES.has(chunk.type)),
        ),
      ),
    );
  }).pipe(
    Effect.catchAll((error) =>
      Effect.gen(function* () {
        const attemptNumber = yield* Ref.updateAndGet(attempts, (count) => count + 1);
        const alreadyEmitted = yield* Ref.get(emitted);
        const now = yield* Clock.currentTimeMillis;

        const providerCause = classifyGenerationCause({ cause: error.cause, provider, now });

        yield* Ref.set(lastCause, providerCause);

        return yield* new AgentStreamAttemptFailure({
          attempt: attemptNumber,
          providerCause,
          retryable:
            !alreadyEmitted &&
            attemptNumber <= AGENT_STREAM_MAX_RETRIES &&
            Option.exists(providerCause, isRetryableProviderFailure),
        });
      }),
    ),
  );

  const announceRetry = ({ providerCause, attempt: attemptNumber }: AgentStreamAttemptFailure) =>
    Option.match(providerCause, {
      onNone: () => Effect.void,
      onSome: (cause) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          writeErrorPart(
            writer,
            toAgentErrorData({
              cause,
              phase: "retrying",
              attempt: attemptNumber,
              maxAttempts: AGENT_STREAM_MAX_RETRIES + 1,
              ...Option.match(providerFailureRetryDelay(cause), {
                onNone: () => ({}),
                onSome: (delay) => ({ nextAttemptAt: now + Duration.toMillis(delay) }),
              }),
            }),
          ),
        ),
    });

  const announceFailure = ({ providerCause, attempt: attemptNumber }: AgentStreamAttemptFailure) =>
    writeErrorPart(
      writer,
      Option.match(providerCause, {
        onNone: () => internalAgentError("The model provider stopped responding partway through."),
        onSome: (cause) => toAgentErrorData({ cause, phase: "failed", attempt: attemptNumber }),
      }),
    ).pipe(
      Effect.zipRight(
        Effect.logError("Agent stream failed", {
          provider,
          attempt: attemptNumber,
          providerCause: Option.getOrUndefined(providerCause)?._tag,
        }),
      ),
    );

  const announceRecovery = Effect.all([Ref.get(attempts), Ref.get(lastCause)]).pipe(
    Effect.flatMap(([count, cause]) =>
      Option.match(cause, {
        onNone: () => Effect.void,
        onSome: (recovered) =>
          writeErrorPart(
            writer,
            toAgentErrorData({
              cause: recovered,
              phase: "recovered",
              attempt: count,
              maxAttempts: AGENT_STREAM_MAX_RETRIES + 1,
            }),
          ),
      }),
    ),
  );

  return yield* attempt.pipe(
    Effect.tapError((failure) => Effect.when(announceRetry(failure), () => failure.retryable)),
    Effect.retry({ schedule: RETRY_SCHEDULE, while: (failure) => failure.retryable }),
    Effect.zipRight(announceRecovery),
    Effect.catchTag("AgentStreamAttemptFailure", announceFailure),
  );
});

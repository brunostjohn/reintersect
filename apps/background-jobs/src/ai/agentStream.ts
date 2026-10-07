import type { ConversationType, ModelProvider } from "@reintersect/database";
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
import { type AiObservability, failureLogFields, withAiSpan } from "@reintersect/effect/services";
import { RetryError } from "ai";
import {
  Cause,
  Clock,
  Duration,
  Effect,
  ExecutionStrategy,
  Option,
  Ref,
  Schedule,
  Schema,
  Scope,
  Stream,
} from "effect";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";
import { declinedAgentError, toAgentErrorData } from "./agentError";
import { internalAgentError } from "./agentErrorCards";

export const AGENT_STREAM_MAX_RETRIES = 3;

const RETRY_BASE = Duration.millis(500);
const RETRY_CAP = Duration.seconds(8);

const PRE_CONTENT_CHUNK_TYPES = new Set<string>(["start", "start-step", "message-metadata"]);

const isDeclinedFinish = (chunk: InferUIMessageChunk<AgentUIMessage>) =>
  chunk.type === "finish" && chunk.finishReason === "content-filter";

class AgentStreamAttemptFailure extends Schema.TaggedError<AgentStreamAttemptFailure>()(
  "AgentStreamAttemptFailure",
  {
    retryable: Schema.Boolean,
    attempt: Schema.Number,
    alreadyEmitted: Schema.Boolean,
    providerCause: Schema.OptionFromSelf(AIProviderCause),
    failure: Schema.Struct({
      errorTag: Schema.UndefinedOr(Schema.String),
      errorMessage: Schema.String,
      errorDetail: Schema.Array(Schema.String),
    }),
    message: Schema.String,
  },
) {}

const providerCauseTag = (providerCause: Option.Option<AIProviderCause>) =>
  Option.getOrUndefined(Option.map(providerCause, (cause) => cause._tag));

interface AttemptFailureMessageOptions {
  readonly attemptNumber: number;
  readonly retryable: boolean;
  readonly providerCause: Option.Option<AIProviderCause>;
}

const attemptFailureMessage = ({
  attemptNumber,
  retryable,
  providerCause,
}: AttemptFailureMessageOptions) =>
  `Attempt ${attemptNumber} ${retryable ? "failed and will be retried" : "failed"}: ${
    providerCauseTag(providerCause) ?? "unclassified provider failure"
  }`;

const attemptFailureOutput = (cause: Cause.Cause<unknown>) =>
  Option.getOrUndefined(
    Option.map(
      Option.filter(Cause.failureOption(cause), Schema.is(AgentStreamAttemptFailure)),
      (failure) => ({
        retryable: failure.retryable,
        provider_cause: providerCauseTag(failure.providerCause),
        already_emitted: failure.alreadyEmitted,
      }),
    ),
  );

const providerDelaySchedule = Schedule.identity<AgentStreamAttemptFailure>().pipe(
  Schedule.addDelay(({ providerCause }) =>
    providerCause.pipe(
      Option.flatMap(providerFailureRetryDelay),
      Option.getOrElse(() => Duration.zero),
    ),
  ),
);

const retrySchedule = (retryLimit: number) =>
  Schedule.exponential(RETRY_BASE).pipe(
    Schedule.union(Schedule.spaced(RETRY_CAP)),
    Schedule.jittered,
    Schedule.intersect(Schedule.recurs(retryLimit)),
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

export type AgentStreamEnd =
  | { readonly _tag: "completed" }
  | { readonly _tag: "declined" }
  | {
      readonly _tag: "failed";
      readonly attempt: number;
      readonly providerCause: Option.Option<AIProviderCause>;
    };

export interface RunAgentStreamOptions {
  readonly agent: ConversationType;
  readonly conversationId: string;
  readonly streamId: string;
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly provider: ModelProvider;
  readonly priorFailure?: AgentErrorData;
  readonly retryLimit?: number;
  readonly openStream: (
    attempt: number,
  ) => Effect.Effect<
    Stream.Stream<InferUIMessageChunk<AgentUIMessage>, AiGenerationError>,
    AiGenerationError,
    Scope.Scope | AiObservability
  >;
}

const withAttemptScope =
  (parent: Scope.Scope) =>
  <A, E, R>(effect: Effect.Effect<A, E, R | Scope.Scope>) =>
    Effect.acquireUseRelease(
      Scope.fork(parent, ExecutionStrategy.sequential),
      (attemptScope) => Effect.provideService(effect, Scope.Scope, attemptScope),
      (attemptScope, exit) => Scope.close(attemptScope, exit),
    );

const writeErrorPart = (writer: UIMessageStreamWriter<AgentUIMessage>, data: AgentErrorData) =>
  Effect.sync(() => writer.write({ type: "data-agentError", id: AGENT_ERROR_PART_ID, data }));

export const runAgentStream = Effect.fn("ai.runAgentStream")(function* ({
  agent,
  conversationId,
  streamId,
  writer,
  provider,
  priorFailure,
  retryLimit = AGENT_STREAM_MAX_RETRIES,
  openStream,
}: RunAgentStreamOptions) {
  const turnScope = yield* Effect.scope;
  const emitted = yield* Ref.make(false);
  const declined = yield* Ref.make(false);
  const attempts = yield* Ref.make(0);
  const lastCause = yield* Ref.make(Option.none<AIProviderCause>());

  const maxAttempts = retryLimit + 1;

  const attempt = Effect.gen(function* () {
    const attemptNumber = (yield* Ref.get(attempts)) + 1;

    yield* Effect.gen(function* () {
      const stream = yield* openStream(attemptNumber);

      yield* Stream.runForEach(stream, (chunk) =>
        Effect.when(
          writeErrorPart(writer, declinedAgentError(provider)).pipe(
            Effect.zipRight(Ref.set(declined, true)),
          ),
          () => isDeclinedFinish(chunk),
        ).pipe(
          Effect.zipRight(Effect.sync(() => writer.write(chunk))),
          Effect.zipRight(
            Effect.when(Ref.set(emitted, true), () => !PRE_CONTENT_CHUNK_TYPES.has(chunk.type)),
          ),
        ),
      );
    }).pipe(
      withAttemptScope(turnScope),
      Effect.catchAll((error) =>
        Effect.gen(function* () {
          yield* Ref.set(attempts, attemptNumber);
          const alreadyEmitted = yield* Ref.get(emitted);
          const now = yield* Clock.currentTimeMillis;

          const providerCause = classifyGenerationCause({ cause: error.cause, provider, now });
          const retryable =
            !alreadyEmitted &&
            attemptNumber <= retryLimit &&
            Option.exists(providerCause, isRetryableProviderFailure);

          yield* Ref.set(lastCause, providerCause);

          return yield* new AgentStreamAttemptFailure({
            attempt: attemptNumber,
            alreadyEmitted,
            providerCause,
            retryable,
            failure: failureLogFields(error.cause),
            message: attemptFailureMessage({ attemptNumber, retryable, providerCause }),
          });
        }),
      ),
      withAiSpan({
        name: "agent_attempt",
        input: { attempt: attemptNumber, provider },
        failureOutput: attemptFailureOutput,
        properties: { attempt: attemptNumber, max_attempts: maxAttempts },
      }),
    );
  });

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
              maxAttempts,
              ...Option.match(providerFailureRetryDelay(cause), {
                onNone: () => ({}),
                onSome: (delay) => ({ nextAttemptAt: now + Duration.toMillis(delay) }),
              }),
            }),
          ),
        ),
    });

  const announceFailure = ({
    providerCause,
    failure,
    attempt: attemptNumber,
  }: AgentStreamAttemptFailure) =>
    writeErrorPart(
      writer,
      Option.match(providerCause, {
        onNone: () => internalAgentError({ agent, reason: "interrupted" }),
        onSome: (cause) =>
          toAgentErrorData({
            cause,
            phase: "failed",
            attempt: attemptNumber,
            failedStreamId: streamId,
          }),
      }),
    ).pipe(
      Effect.zipRight(
        Effect.logError("Agent stream failed", {
          conversationId,
          streamId,
          provider,
          attempt: attemptNumber,
          providerCause: Option.getOrUndefined(providerCause)?._tag,
          ...failure,
        }),
      ),
      Effect.as<AgentStreamEnd>({ _tag: "failed", attempt: attemptNumber, providerCause }),
    );

  const announcePriorRecovery = Option.match(Option.fromNullable(priorFailure), {
    onNone: () => Effect.void,
    onSome: (prior) =>
      Effect.unlessEffect(
        writeErrorPart(writer, { ...prior, phase: "recovered" }),
        Ref.get(declined),
      ),
  });

  const announceRecovery = Effect.all([Ref.get(attempts), Ref.get(lastCause)]).pipe(
    Effect.flatMap(([count, cause]) =>
      Option.match(cause, {
        onNone: () => announcePriorRecovery,
        onSome: (recovered) =>
          writeErrorPart(
            writer,
            toAgentErrorData({
              cause: recovered,
              phase: "recovered",
              attempt: count,
              maxAttempts,
            }),
          ),
      }),
    ),
  );

  const announceCompletion = Effect.if(Ref.get(declined), {
    onTrue: () => Effect.succeed<AgentStreamEnd>({ _tag: "declined" }),
    onFalse: () => Effect.succeed<AgentStreamEnd>({ _tag: "completed" }),
  });

  return yield* attempt.pipe(
    Effect.tapError((failure) => Effect.when(announceRetry(failure), () => failure.retryable)),
    Effect.retry({ schedule: retrySchedule(retryLimit), while: (failure) => failure.retryable }),
    Effect.zipRight(announceRecovery),
    Effect.zipRight(announceCompletion),
    Effect.catchTag("AgentStreamAttemptFailure", announceFailure),
  );
});

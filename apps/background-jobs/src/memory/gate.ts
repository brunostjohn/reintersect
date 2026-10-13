import type {
  MemoryExtractionSource,
  MemoryExtractionSourceKind,
  MemoryModelInput,
} from "@reintersect/agent-memory";
import type { TypeSafeRequestError, TypeSafeUnavailableError } from "@reintersect/effect/errors";
import type {
  AgentMemoryExtractionTrigger,
  AgentMemoryGateReason,
} from "@reintersect/effect/services";
import type { MemoryConversationOwner } from "#memory/types";
import { isRetryableTypeSafeError } from "@reintersect/effect/errors";
import { AnalyticsService, TypeSafe } from "@reintersect/effect/services";
import { Array, Duration, Effect, Option, Record, Schedule, Schema } from "effect";
import {
  MEMORY_GATE_DEFAULT_MODEL,
  MEMORY_GATE_QUESTIONS_VERSION,
  memoryGateEnabled,
  memoryGateExtracts,
  memoryGateQuestions,
  memoryGateThreshold,
  memoryGateTuning,
} from "#memory/gateQuestions";
import { memoryGateState } from "#memory/gateState";

export class MemoryGateDecodeError extends Schema.TaggedError<MemoryGateDecodeError>()(
  "MemoryGateDecodeError",
  { message: Schema.String },
) {}

export const MEMORY_GATE_RETRY_LIMIT = 3;

const MEMORY_GATE_RETRY_AFTER_CEILING = Duration.seconds(8);

const NoulAnswerSchema = Schema.Struct({ noul: Schema.Number.pipe(Schema.between(0, 1)) });

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

const retryAfterMs = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError" && error.cause._tag === "TypeSafeRateLimitedCause"
    ? error.cause.retryAfterMs
    : Option.none<number>();

const retriesWithinBudget = (error: JevFailure) =>
  isRetryableTypeSafeError(error) &&
  !Option.exists(
    retryAfterMs(error),
    (millis) => millis > Duration.toMillis(MEMORY_GATE_RETRY_AFTER_CEILING),
  );

const gateBackoff = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("4 seconds")),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(MEMORY_GATE_RETRY_LIMIT)),
  Schedule.whileInput(retriesWithinBudget),
);

const gateRetry = Schedule.identity<JevFailure>().pipe(
  Schedule.intersect(gateBackoff),
  Schedule.modifyDelay(([error], delay) =>
    Option.match(retryAfterMs(error), {
      onNone: () => delay,
      onSome: (millis) => Duration.max(delay, Duration.millis(millis)),
    }),
  ),
);

export interface AskMemoryGateOptions {
  readonly modelInput: MemoryModelInput;
  readonly model: string;
}

export const askMemoryGate = Effect.fn("memory.gate.ask")(function* ({
  model,
  modelInput,
}: AskMemoryGateOptions) {
  const typeSafe = yield* TypeSafe;

  const questions = memoryGateQuestions(modelInput.mode);
  const [elapsed, result] = yield* typeSafe
    .systemOne({ model, questions, state: memoryGateState(modelInput) })
    .pipe(Effect.retry(gateRetry), Effect.timed);
  const decoded = yield* Schema.decodeUnknown(
    Schema.Struct(Record.map(questions, () => NoulAnswerSchema)),
  )(result.answers).pipe(
    Effect.mapError(
      () => new MemoryGateDecodeError({ message: "Jev's answers do not match the gate questions" }),
    ),
  );
  const answers = Record.map(decoded, ({ noul }) => noul);

  return {
    probability: Array.reduce(Record.values(answers), 0, (highest, answer) =>
      Math.max(highest, answer),
    ),
    answers,
    usage: { inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens },
    durationMs: Math.round(Duration.toMillis(elapsed)),
  };
});

type AskMemoryGateResult = Effect.Effect.Success<ReturnType<typeof askMemoryGate>>;

export interface MemoryGateDecision {
  readonly extract: boolean;
  readonly reason: AgentMemoryGateReason;
  readonly probability: Option.Option<number>;
}

const failOpen = (reason: Exclude<AgentMemoryGateReason, "jev_positive" | "jev_negative">) => ({
  decision: {
    extract: true,
    reason,
    probability: Option.none<number>(),
  } satisfies MemoryGateDecision,
  answer: Option.none<AskMemoryGateResult>(),
});

const defaultTuning = {
  model: MEMORY_GATE_DEFAULT_MODEL,
  threshold: Option.none<number>(),
  disabledKinds: Array.empty<MemoryExtractionSourceKind>(),
};

const failedJev = (cause: string) =>
  Effect.logWarning("Jev could not judge this memory window, so it is extracted", { cause }).pipe(
    Effect.as(failOpen("jev_failed")),
  );

export interface GateMemoryExtractionOptions {
  readonly insertId: string;
  readonly owner: Option.Option<MemoryConversationOwner>;
  readonly source: MemoryExtractionSource;
  readonly trigger: AgentMemoryExtractionTrigger;
}

export const gateMemoryExtraction = Effect.fn("memory.gate")(function* ({
  insertId,
  owner,
  source,
  trigger,
}: GateMemoryExtractionOptions) {
  const analyticsService = yield* AnalyticsService;

  const enabled = yield* Effect.orDie(memoryGateEnabled);
  const config = enabled ? yield* Effect.orDie(memoryGateTuning) : defaultTuning;
  const { personalExtraction, sourceKind } = source.mode;
  const threshold = Option.getOrElse(config.threshold, () => memoryGateThreshold(sourceKind));
  const disabled = !enabled || Array.contains(config.disabledKinds, sourceKind);
  const [elapsed, { answer, decision }] = yield* Effect.if(disabled, {
    onTrue: () => Effect.succeed(failOpen("gate_disabled")),
    onFalse: () =>
      askMemoryGate({ model: config.model, modelInput: source }).pipe(
        Effect.map((verdict) => {
          const extract = memoryGateExtracts({ probability: verdict.probability, threshold });

          return {
            decision: {
              extract,
              reason: extract ? "jev_positive" : "jev_negative",
              probability: Option.some(verdict.probability),
            } satisfies MemoryGateDecision,
            answer: Option.some(verdict),
          };
        }),
        Effect.catchTags({
          TypeSafeUnavailableError: () => Effect.succeed(failOpen("jev_unavailable")),
          TypeSafeRequestError: ({ cause }) => failedJev(cause._tag),
          MemoryGateDecodeError: ({ _tag }) => failedJev(_tag),
        }),
      ),
  }).pipe(Effect.timed);
  const durationMs = Math.round(Duration.toMillis(elapsed));

  yield* Effect.annotateCurrentSpan({
    "memory.gate.source_kind": sourceKind,
    "memory.gate.model": config.model,
    "memory.gate.questions_version": MEMORY_GATE_QUESTIONS_VERSION,
    "memory.gate.threshold": threshold,
    "memory.gate.reason": decision.reason,
    "memory.gate.extract": decision.extract,
    "memory.gate.duration_ms": durationMs,
  });
  yield* Option.match(answer, {
    onNone: () => Effect.void,
    onSome: ({ probability, usage }) =>
      Effect.annotateCurrentSpan({
        "memory.gate.probability": probability,
        "memory.gate.input_tokens": usage.inputTokens,
        "memory.gate.output_tokens": usage.outputTokens,
      }),
  });
  yield* Option.match(
    Option.filter(owner, () => !disabled),
    {
      onNone: () => Effect.void,
      onSome: ({ memberId, orgId, userId }) =>
        analyticsService
          .forSubject({ memberId, orgId, userId })
          .capture("memory_extraction_gated", {
            $insert_id: `${insertId}-gate`,
            duration_ms: durationMs,
            extract: decision.extract,
            input_tokens: Option.getOrUndefined(
              Option.map(answer, ({ usage }) => usage.inputTokens),
            ),
            message_count: source.newMessages.length,
            mode: personalExtraction ? "personal" : "work",
            model: config.model,
            output_tokens: Option.getOrUndefined(
              Option.map(answer, ({ usage }) => usage.outputTokens),
            ),
            probability: Option.getOrUndefined(decision.probability),
            questions_version: MEMORY_GATE_QUESTIONS_VERSION,
            reason: decision.reason,
            source_kind: sourceKind,
            threshold,
            trigger,
          }),
    },
  );

  return decision;
});

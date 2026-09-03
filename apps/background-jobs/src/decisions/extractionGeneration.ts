import {
  type DecisionConversation,
  decodePreparedDecisionExtraction,
  describeDecisionValidationIssues,
  type PreparedDecisionConversation,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { withAiSpan } from "@reintersect/effect/services";
import { Effect, Either } from "effect";
import { extractDecision, repairDecisionExtraction } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { extractionValidationAttributes } from "#decisions/validationTelemetry";

const extractionAttempt = Effect.fn("decision.extract.attempt")(function* (
  prepared: PreparedDecisionConversation,
) {
  const initial = yield* extractDecision(prepared.conversation);
  const initialDecode = yield* Effect.either(
    decodePreparedDecisionExtraction(prepared, initial.extraction).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(extractionValidationAttributes(error.issues)),
      ),
      Effect.withSpan("decision.extract.validate.initial"),
    ),
  );

  if (Either.isRight(initialDecode)) {
    yield* Effect.annotateCurrentSpan({
      "decision.extraction.outcome": initialDecode.right.outcome,
      "decision.repair.attempted": false,
    });

    return {
      status: "completed" as const,
      model: initial.model,
      promptVersion: initial.promptVersion,
      reasoningEffort: initial.reasoningEffort,
      usage: initial.usage,
      initialWire: initial.extraction,
      repair: null,
      extraction: initialDecode.right,
    };
  }

  yield* Effect.annotateCurrentSpan({ "decision.repair.attempted": true });

  const validationError = describeDecisionValidationIssues(initialDecode.left.issues);
  const repaired = yield* repairDecisionExtraction({
    conversation: prepared.conversation,
    invalidExtraction: initial.extraction,
    validationError,
  });
  const repairedDecode = yield* Effect.either(
    decodePreparedDecisionExtraction(prepared, repaired.extraction).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(extractionValidationAttributes(error.issues)),
      ),
      Effect.withSpan("decision.extract.validate.repair"),
    ),
  );

  if (Either.isLeft(repairedDecode)) {
    yield* Effect.annotateCurrentSpan({ "decision.repair.outcome": "invalid" });

    return {
      status: "invalid" as const,
      model: repaired.model,
      promptVersion: repaired.promptVersion,
      reasoningEffort: repaired.reasoningEffort,
      usage: combineDecisionModelUsage([initial.usage, repaired.usage]),
      initialWire: initial.extraction,
      initialError: initialDecode.left,
      repair: {
        wire: repaired.extraction,
        error: repairedDecode.left,
      },
    };
  }

  yield* Effect.annotateCurrentSpan({
    "decision.extraction.outcome": repairedDecode.right.outcome,
    "decision.repair.outcome": "completed",
  });

  return {
    status: "completed" as const,
    model: repaired.model,
    promptVersion: repaired.promptVersion,
    reasoningEffort: repaired.reasoningEffort,
    usage: combineDecisionModelUsage([initial.usage, repaired.usage]),
    initialWire: initial.extraction,
    repair: {
      wire: repaired.extraction,
      validationError,
    },
    extraction: repairedDecode.right,
  };
});

type DecisionExtractionAttempt = Effect.Effect.Success<ReturnType<typeof extractionAttempt>>;

const extractionSpanOutput = (result: DecisionExtractionAttempt) => ({
  status: result.status,
  outcome: result.status === "completed" ? result.extraction.outcome : undefined,
  repair_attempted: result.repair !== null,
  model_calls: result.usage.calls,
  cost_usd: result.usage.costUsd,
});

export const attemptDecisionExtraction = (prepared: PreparedDecisionConversation) =>
  extractionAttempt(prepared).pipe(
    withAiSpan({
      name: "decision_extraction",
      input: {
        message_count: prepared.conversation.messages.length,
        member_count: prepared.conversation.members.length,
      },
      output: extractionSpanOutput,
    }),
  );

export const generateNormalizedDecision = Effect.fn("decision.extract.normalized")(function* (
  conversation: DecisionConversation,
) {
  const prepared = yield* prepareDecisionConversation(conversation);

  return yield* generateNormalizedPreparedDecision(prepared);
});

export const generateNormalizedPreparedDecision = Effect.fn("decision.extract.normalizedPrepared")(
  function* (prepared: PreparedDecisionConversation) {
    const result = yield* attemptDecisionExtraction(prepared);

    if (result.status === "invalid") {
      return yield* result.repair.error;
    }

    return result;
  },
);

import { type DecisionConversation, decodeDecisionExtraction } from "@reintersect/decisions";
import { withAiSpan } from "@reintersect/effect/services";
import { Array, Effect, Either } from "effect";
import { extractDecision, repairDecisionExtraction } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { extractionValidationAttributes } from "#decisions/validationTelemetry";

const extractionAttempt = Effect.fn("decision.extract.attempt")(function* (
  conversation: DecisionConversation,
) {
  const initial = yield* extractDecision(conversation);
  const initialDecode = yield* Effect.either(
    decodeDecisionExtraction(conversation, initial.extraction).pipe(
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

  const validationError = Array.join(initialDecode.left.issues, "\n");
  const repaired = yield* repairDecisionExtraction({
    conversation,
    invalidExtraction: initial.extraction,
    validationError,
  });
  const repairedDecode = yield* Effect.either(
    decodeDecisionExtraction(conversation, repaired.extraction).pipe(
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

export const attemptDecisionExtraction = (conversation: DecisionConversation) =>
  extractionAttempt(conversation).pipe(
    withAiSpan({
      name: "decision_extraction",
      input: {
        message_count: conversation.messages.length,
        member_count: conversation.members.length,
      },
      output: extractionSpanOutput,
    }),
  );

export const generateNormalizedDecision = Effect.fn("decision.extract.normalized")(function* (
  conversation: DecisionConversation,
) {
  const result = yield* attemptDecisionExtraction(conversation);

  if (result.status === "invalid") {
    return yield* result.repair.error;
  }

  return result;
});

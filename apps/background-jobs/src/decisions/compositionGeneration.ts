import {
  type DecidedDecisionExtraction,
  DecisionCompositionContext,
  decodeDecisionComposition,
  describeDecisionValidationIssues,
  prepareDecisionComposition,
} from "@reintersect/decisions";
import { withAiSpan } from "@reintersect/effect/services";
import { Effect, Either } from "effect";
import { composeDecision, repairDecisionComposition } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { compositionValidationAttributes } from "#decisions/validationTelemetry";

const compositionAttempt = Effect.gen(function* () {
  const initial = yield* composeDecision;
  const initialNormalized = yield* Effect.either(
    decodeDecisionComposition(initial.composition).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(compositionValidationAttributes(error.issues)),
      ),
      Effect.withSpan("decision.compose.validate.initial"),
    ),
  );

  if (Either.isRight(initialNormalized)) {
    yield* Effect.annotateCurrentSpan({ "decision.repair.attempted": false });

    return {
      status: "completed" as const,
      model: initial.model,
      promptVersion: initial.promptVersion,
      reasoningEffort: initial.reasoningEffort,
      usage: initial.usage,
      initialWire: initial.composition,
      repair: null,
      composition: initialNormalized.right,
    };
  }

  yield* Effect.annotateCurrentSpan({ "decision.repair.attempted": true });

  const validationError = describeDecisionValidationIssues(initialNormalized.left.issues);
  const repaired = yield* repairDecisionComposition({
    invalidComposition: initial.composition,
    validationError,
  });
  const repairedNormalized = yield* Effect.either(
    decodeDecisionComposition(repaired.composition).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(compositionValidationAttributes(error.issues)),
      ),
      Effect.withSpan("decision.compose.validate.repair"),
    ),
  );
  const usage = combineDecisionModelUsage([initial.usage, repaired.usage]);

  if (Either.isLeft(repairedNormalized)) {
    yield* Effect.annotateCurrentSpan({ "decision.repair.outcome": "invalid" });

    return {
      status: "invalid" as const,
      model: repaired.model,
      promptVersion: repaired.promptVersion,
      reasoningEffort: repaired.reasoningEffort,
      usage,
      initialWire: initial.composition,
      initialError: initialNormalized.left,
      repair: { wire: repaired.composition, error: repairedNormalized.left },
    };
  }

  yield* Effect.annotateCurrentSpan({ "decision.repair.outcome": "completed" });

  return {
    status: "completed" as const,
    model: repaired.model,
    promptVersion: repaired.promptVersion,
    reasoningEffort: repaired.reasoningEffort,
    usage,
    initialWire: initial.composition,
    repair: { wire: repaired.composition, validationError },
    composition: repairedNormalized.right,
  };
}).pipe(Effect.withSpan("decision.compose.attempt"));

type DecisionCompositionAttempt = Effect.Effect.Success<typeof compositionAttempt>;

const compositionSpanOutput = (result: DecisionCompositionAttempt) => ({
  status: result.status,
  repair_attempted: result.repair !== null,
  model_calls: result.usage.calls,
  cost_usd: result.usage.costUsd,
});

export const attemptDecisionComposition = Effect.gen(function* () {
  const prepared = yield* DecisionCompositionContext;
  const { extraction } = prepared;

  return yield* compositionAttempt.pipe(
    withAiSpan({
      name: "decision_composition",
      input: {
        goal_count: extraction.goals.length,
        entity_count: extraction.entities.length,
        evidence_count: extraction.evidence.length,
        option_count: extraction.options.length,
        action_item_count: extraction.actionItems.length,
        review_trigger_count: extraction.reviewTriggers.length,
        unresolved_question_count: extraction.unresolvedQuestions.length,
      },
      output: compositionSpanOutput,
    }),
  );
});

const completeDecisionComposition = Effect.gen(function* () {
  const result = yield* attemptDecisionComposition;

  if (result.status === "invalid") {
    return yield* result.repair.error;
  }

  return result;
});

export const generateNormalizedPreparedComposition = completeDecisionComposition.pipe(
  Effect.withSpan("decision.compose.normalized"),
);

export const generateNormalizedComposition = Effect.fn("decision.compose.normalized")(function* (
  extraction: DecidedDecisionExtraction,
) {
  const prepared = yield* prepareDecisionComposition(extraction);

  return yield* completeDecisionComposition.pipe(
    Effect.provideService(DecisionCompositionContext, prepared),
  );
});

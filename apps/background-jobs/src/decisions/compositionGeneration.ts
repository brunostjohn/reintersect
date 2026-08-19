import {
  type DecidedDecisionExtraction,
  normalizeDecisionComposition,
} from "@reintersect/decisions";
import { Effect, Either } from "effect";
import { composeDecision, repairDecisionComposition } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { compositionValidationAttributes } from "#decisions/validationTelemetry";

export const attemptDecisionComposition = Effect.fn("decision.compose.attempt")(function* (
  extraction: DecidedDecisionExtraction,
) {
  const initial = yield* composeDecision(extraction);
  const initialNormalized = yield* Effect.either(
    normalizeDecisionComposition(extraction, initial.composition).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(compositionValidationAttributes(error)),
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

  const validationError = String(initialNormalized.left);
  const repaired = yield* repairDecisionComposition({
    extraction,
    invalidComposition: initial.composition,
    validationError,
  });
  const repairedNormalized = yield* Effect.either(
    normalizeDecisionComposition(extraction, repaired.composition).pipe(
      Effect.tapError((error) =>
        Effect.annotateCurrentSpan(compositionValidationAttributes(error)),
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
});

export const generateNormalizedComposition = Effect.fn("decision.compose.normalized")(function* (
  extraction: DecidedDecisionExtraction,
) {
  const result = yield* attemptDecisionComposition(extraction);

  if (result.status === "invalid") {
    return yield* result.repair.error;
  }

  return result;
});

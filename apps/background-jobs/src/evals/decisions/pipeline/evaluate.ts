import {
  type DecisionComposition,
  type DecisionConversation,
  type DecisionExtraction,
  normalizeDecisionComposition,
  renderDecisionDocument,
} from "@reintersect/decisions";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { generateNormalizedComposition } from "#decisions/compositionGeneration";
import { generateNormalizedDecision } from "#decisions/extractionGeneration";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { scoreDecisionComposition } from "#evals/decisions/composition/assertions";

class InsufficientDecisionEvaluationError extends Schema.TaggedError<InsufficientDecisionEvaluationError>()(
  "InsufficientDecisionEvaluationError",
  { reason: Schema.String },
) {}

export const evaluateDecisionComposition = Effect.fn("decision.eval.compose")(function* (
  extraction: DecisionExtraction,
) {
  if (extraction.outcome === "insufficient") {
    return yield* new InsufficientDecisionEvaluationError({ reason: extraction.reason });
  }

  const generated = yield* generateNormalizedComposition(extraction);
  const evaluation = scoreDecisionComposition(extraction, generated.composition);

  return {
    model: generated.model,
    promptVersion: generated.promptVersion,
    reasoningEffort: generated.reasoningEffort,
    usage: generated.usage,
    repaired: generated.repair !== null,
    composition: generated.composition,
    evaluation,
  };
});

export const evaluateDecisionRender = Effect.fn("decision.eval.render")(function* (
  extraction: Extract<DecisionExtraction, { outcome: "decided" }>,
  composition: DecisionComposition,
) {
  const normalizedComposition = yield* normalizeDecisionComposition(extraction, composition);
  const document = yield* renderDecisionDocument(extraction, normalizedComposition);
  const documentText = yield* convertToPlainText("decisions", document);

  return { titleText: normalizedComposition.title, document, documentText };
});

export const runDecisionEvaluation = Effect.fn("decision.eval.run")(function* (
  conversation: DecisionConversation,
) {
  const extracted = yield* generateNormalizedDecision(conversation);

  if (extracted.extraction.outcome === "insufficient") {
    return yield* new InsufficientDecisionEvaluationError({
      reason: extracted.extraction.reason,
    });
  }

  const composed = yield* evaluateDecisionComposition(extracted.extraction);

  return {
    extractionModel: extracted.model,
    extractionPromptVersion: extracted.promptVersion,
    compositionModel: composed.model,
    compositionPromptVersion: composed.promptVersion,
    extractionUsage: extracted.usage,
    compositionUsage: composed.usage,
    usage: combineDecisionModelUsage([extracted.usage, composed.usage]),
    extraction: extracted.extraction,
    composition: composed.composition,
    compositionEvaluation: composed.evaluation,
    artifact: yield* evaluateDecisionRender(extracted.extraction, composed.composition),
  };
});

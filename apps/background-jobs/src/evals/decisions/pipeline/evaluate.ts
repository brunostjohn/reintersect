import {
  createProductionDecisionRenderContext,
  createTextObjectReferenceResolver,
  DecisionCompositionContext,
  type DecisionConversation,
  type DecisionExtraction,
  DecisionRenderContext,
  type PreparedDecisionComposition,
  type PreparedDecisionConversation,
  prepareDecisionComposition,
  prepareDecisionConversation,
  renderValidatedDecisionDocument,
  type ValidatedDecisionComposition,
} from "@reintersect/decisions";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { generateNormalizedPreparedComposition } from "#decisions/compositionGeneration";
import { generateNormalizedPreparedDecision } from "#decisions/extractionGeneration";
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

  const prepared = prepareDecisionComposition(extraction);

  return yield* evaluatePreparedDecisionComposition.pipe(
    Effect.provideService(DecisionCompositionContext, prepared),
  );
});

export const evaluatePreparedDecisionComposition = Effect.gen(function* () {
  const prepared = yield* DecisionCompositionContext;

  const generated = yield* generateNormalizedPreparedComposition;
  const evaluation = scoreDecisionComposition(prepared.extraction, generated.composition);

  return {
    model: generated.model,
    promptVersion: generated.promptVersion,
    reasoningEffort: generated.reasoningEffort,
    usage: generated.usage,
    initialWire: generated.initialWire,
    repair: generated.repair,
    composition: generated.composition,
    evaluation,
  };
}).pipe(Effect.withSpan("decision.eval.compose.prepared"));

interface EvaluateDecisionRenderOptions {
  readonly composition: ValidatedDecisionComposition;
  readonly preparedComposition: PreparedDecisionComposition;
  readonly preparedConversation: PreparedDecisionConversation;
}

export const evaluateDecisionRender = Effect.fn("decision.eval.render")(function* ({
  composition,
  preparedComposition,
  preparedConversation,
}: EvaluateDecisionRenderOptions) {
  const document = yield* renderValidatedDecisionDocument({ composition }).pipe(
    Effect.provideService(
      DecisionRenderContext,
      createProductionDecisionRenderContext({
        composition: preparedComposition,
        conversation: preparedConversation,
        referenceRenderer: createTextObjectReferenceResolver(),
      }),
    ),
  );
  const documentText = yield* convertToPlainText("decisions", document);

  return { titleText: composition.title, document, documentText };
});

export const runDecisionEvaluation = Effect.fn("decision.eval.run")(function* (
  conversation: DecisionConversation,
) {
  const preparedConversation = yield* prepareDecisionConversation(conversation);
  const extracted = yield* generateNormalizedPreparedDecision(preparedConversation);

  if (extracted.extraction.outcome === "insufficient") {
    return yield* new InsufficientDecisionEvaluationError({
      reason: extracted.extraction.reason,
    });
  }

  const preparedComposition = prepareDecisionComposition(
    extracted.extraction,
    preparedConversation,
  );
  const composed = yield* evaluatePreparedDecisionComposition.pipe(
    Effect.provideService(DecisionCompositionContext, preparedComposition),
  );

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
    artifact: yield* evaluateDecisionRender({
      composition: composed.composition,
      preparedComposition,
      preparedConversation,
    }),
  };
});

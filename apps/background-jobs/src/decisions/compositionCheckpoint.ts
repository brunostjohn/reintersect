import { PrismaService } from "@reintersect/database";
import {
  COMPOSITION_PROMPT_VERSION,
  DecisionCompositionSchema,
  type DecisionExtraction,
} from "@reintersect/decisions";
import { Effect, Option, Schema } from "effect";
import { generateNormalizedComposition } from "#decisions/compositionGeneration";
import { advanceCurrentDecisionRun, isCurrentDecisionCheckpoint } from "#decisions/runState";

interface DecisionCompositionRun {
  id: string;
  postId: string;
  privateData: {
    composition: unknown;
    compositionPromptVersion: string | null;
    pipelineVersion: string;
  };
}

export const loadOrGenerateComposition = Effect.fn("decision.loadOrGenerateComposition")(function* (
  run: DecisionCompositionRun,
  extraction: Extract<DecisionExtraction, { outcome: "decided" }>,
) {
  const db = yield* PrismaService;
  const storedComposition = run.privateData?.composition;

  yield* Effect.annotateCurrentSpan({
    "decision.post_id": run.postId,
    "decision.run_id": run.id,
  });

  if (
    isCurrentDecisionCheckpoint({
      checkpoint: storedComposition,
      currentVersion: COMPOSITION_PROMPT_VERSION,
      storedVersion: run.privateData.compositionPromptVersion,
    })
  ) {
    yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": true });

    return Option.some(yield* Schema.decodeUnknown(DecisionCompositionSchema)(storedComposition));
  }

  yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": false });

  const generated = yield* generateNormalizedComposition(extraction).pipe(
    Effect.annotateSpans({
      "decision.post_id": run.postId,
      "decision.run_id": run.id,
    }),
  );
  const { composition } = generated;

  yield* Effect.annotateCurrentSpan({
    "decision.model.calls": generated.usage.calls,
    ...(generated.usage.costUsd === null
      ? {}
      : { "decision.model.total_cost_usd": generated.usage.costUsd }),
  });

  const advanced = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.teamMessageBoardPostDecisionRunPrivate.upsert({
        where: { runId: run.id },
        create: {
          runId: run.id,
          pipelineVersion: run.privateData.pipelineVersion,
          composition,
          compositionModel: generated.model,
          compositionPromptVersion: generated.promptVersion,
        },
        update: {
          composition,
          compositionModel: generated.model,
          compositionPromptVersion: generated.promptVersion,
          failureCode: null,
        },
      });
      return yield* advanceCurrentDecisionRun(run.id, {
        status: "composing",
        failureReason: null,
        completedAt: null,
      });
    }),
  );

  return advanced ? Option.some(composition) : Option.none();
});

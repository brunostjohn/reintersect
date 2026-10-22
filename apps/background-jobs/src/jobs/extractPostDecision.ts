import { PrismaService } from "@reintersect/database";
import {
  DecisionExtractionSchema,
  decodePreparedDecisionConversation,
  EXTRACTION_PROMPT_VERSION,
} from "@reintersect/decisions";
import { Clock, Effect, Option, Schema } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { generateNormalizedPreparedDecision } from "#decisions/extractionGeneration";
import {
  captureDecisionRunEvent,
  captureDecisionRunTrace,
  withDecisionRunTraceContext,
} from "#decisions/observability";
import {
  advanceCurrentDecisionRun,
  failDecisionRun,
  isCurrentDecisionCheckpoint,
  loadActiveDecisionRun,
} from "#decisions/runState";
import { ExtractPostDecisionDefinition } from "#jobDefinitions/extractPostDecision";
import { implementJob } from "#lib/jobs/index";
import { DecisionPipelineScheduler } from "#services/decisionPipeline";

interface DecisionRunCheckpoint {
  id: string;
  postId: string;
  privateData: {
    conversation: unknown;
    extraction: unknown;
    extractionPromptVersion: string | null;
    pipelineVersion: string;
  };
}

const loadOrGenerateExtraction = Effect.fn("decision.loadOrGenerateExtraction")(function* (
  run: DecisionRunCheckpoint,
) {
  const db = yield* PrismaService;
  const storedExtraction = run.privateData?.extraction;

  yield* Effect.annotateCurrentSpan({
    "decision.post_id": run.postId,
    "decision.run_id": run.id,
  });

  if (
    isCurrentDecisionCheckpoint({
      checkpoint: storedExtraction,
      currentVersion: EXTRACTION_PROMPT_VERSION,
      storedVersion: run.privateData.extractionPromptVersion,
    })
  ) {
    yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": true });

    const extraction = yield* Schema.decodeUnknown(DecisionExtractionSchema)(storedExtraction);
    const now = yield* Clock.currentTimeMillis;

    const insufficient = extraction.outcome === "insufficient";
    const advanced = yield* advanceCurrentDecisionRun(run.id, {
      status: insufficient ? "insufficient" : "composing",
      failureReason: insufficient ? extraction.reason : null,
      completedAt: insufficient ? new Date(now) : null,
    });
    yield* db.teamMessageBoardPostDecisionRunPrivate
      .update({
        where: { runId: run.id },
        data: { failureCode: insufficient ? "insufficient-context" : null },
      })
      .pipe(Effect.when(() => advanced));

    return advanced ? Option.some(extraction) : Option.none();
  }

  yield* Effect.annotateCurrentSpan({ "decision.checkpoint.reused": false });

  const prepared = yield* decodePreparedDecisionConversation(run.privateData?.conversation);
  const generated = yield* generateNormalizedPreparedDecision(prepared).pipe(
    Effect.annotateSpans({
      "decision.post_id": run.postId,
      "decision.run_id": run.id,
    }),
    withDiscordContentPrivacy([run.postId]),
  );
  const { extraction } = generated;

  yield* Effect.annotateCurrentSpan({
    "decision.extraction.outcome": extraction.outcome,
    "decision.model.calls": generated.usage.calls,
    ...(generated.usage.costUsd === null
      ? {}
      : { "decision.model.total_cost_usd": generated.usage.costUsd }),
  });
  const now = yield* Clock.currentTimeMillis;
  const runState =
    extraction.outcome === "insufficient"
      ? {
          status: "insufficient" as const,
          failureCode: "insufficient-context",
          failureReason: extraction.reason,
          completedAt: new Date(now),
        }
      : {
          status: "composing" as const,
          failureCode: null,
          failureReason: null,
          completedAt: null,
        };

  const advanced = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.teamMessageBoardPostDecisionRunPrivate.upsert({
        where: { runId: run.id },
        create: {
          runId: run.id,
          pipelineVersion: run.privateData.pipelineVersion,
          extraction,
          extractionModel: generated.model,
          extractionPromptVersion: generated.promptVersion,
          failureCode: runState.failureCode,
        },
        update: {
          extraction,
          extractionModel: generated.model,
          extractionPromptVersion: generated.promptVersion,
          composition: null,
          compositionModel: null,
          compositionPromptVersion: null,
          failureCode: runState.failureCode,
        },
      });
      return yield* advanceCurrentDecisionRun(run.id, {
        status: runState.status,
        failureReason: runState.failureReason,
        completedAt: runState.completedAt,
      });
    }),
  );

  return advanced ? Option.some(extraction) : Option.none();
});

export const ExtractPostDecision = implementJob(ExtractPostDecisionDefinition, {
  run: Effect.fn("ExtractPostDecisionJob.run")(function* ({ decisionRunId }) {
    const scheduler = yield* DecisionPipelineScheduler;

    yield* Effect.annotateCurrentSpan({
      "decision.run_id": decisionRunId,
      "decision.stage": "extract",
    });

    const runOption = yield* loadActiveDecisionRun({ decisionRunId });

    if (Option.isNone(runOption)) return;

    const run = runOption.value;
    yield* Effect.annotateCurrentSpan({ "decision.post_id": run.postId });

    const extractionOption = yield* loadOrGenerateExtraction(run).pipe(
      withDecisionRunTraceContext(run),
    );

    if (Option.isNone(extractionOption)) return;

    const extraction = extractionOption.value;
    if (extraction.outcome === "insufficient") {
      yield* captureDecisionRunTrace({
        decisionRunId: run.id,
        status: "insufficient",
        failureCode: "insufficient-context",
      });

      return yield* captureDecisionRunEvent({
        run,
        capture: (session) =>
          session.capture("decision_insufficient", {
            post_id: run.postId,
            decision_run_id: run.id,
            $insert_id: `decision-insufficient-${run.id}`,
          }),
      });
    }

    yield* scheduler.scheduleComposition(run.id);
  }),
  onFinalFailure: ({ decisionRunId }: { decisionRunId: string }) =>
    failDecisionRun({
      decisionRunId,
      failureCode: "extraction-failed",
      failureReason: "We couldn't finish this decision cleanly. Try again in a moment.",
    }),
});

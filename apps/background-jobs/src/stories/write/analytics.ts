import type { StoryPassApplied, StoryRevisionReasonForWrite } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryPass } from "#stories/write/types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Effect, Number, Option } from "effect";
import { storyOpCites, storyOpSentences } from "#stories/write/ops";
import { simulateOps, writerWordCount } from "#stories/write/simulate";

export interface StoryPassReport {
  readonly pass: StoryPass;
  readonly result: StoryWriterPassResult;
  readonly applied: StoryPassApplied;
}

export interface StoryWriteSubject {
  readonly organizationId: string;
  readonly storyId: string;
  readonly circleId: Option.Option<string>;
}

const overridesHuman = (op: StoryOp) =>
  (op.kind === "ReviseBlock" ||
    op.kind === "FoldHistory" ||
    op.kind === "DeleteBlock" ||
    op.kind === "SetStatus" ||
    op.kind === "Retitle") &&
  op.overridesHuman;

const wordsMoved = ({ pass, result, applied }: StoryPassReport) =>
  writerWordCount(
    simulateOps({
      blocks: result.ctx.blocks,
      ops: Array.map(applied.applied, ({ index, op }) => ({ index, op })),
      pass,
    }),
  ) - writerWordCount(result.ctx.blocks);

const submittedProblems = ({ result }: StoryPassReport) =>
  result.outcome._tag === "Submitted" ? result.outcome.problems : [];

const validationDrops = ({ result }: StoryPassReport) =>
  result.outcome._tag === "Submitted" ? result.outcome.drops.length : 0;

export interface CaptureStoryUpdatedOptions {
  readonly subject: StoryWriteSubject;
  readonly reason: StoryRevisionReasonForWrite;
  readonly deadlineAt: number;
  readonly reports: Array.NonEmptyReadonlyArray<StoryPassReport>;
}

export const captureStoryUpdated = Effect.fn("stories.write.storyUpdated")(
  function* ({ subject, reason, deadlineAt, reports }: CaptureStoryUpdatedOptions) {
    const analytics = yield* AnalyticsService;

    const applied = Array.flatMap(reports, (report) => report.applied.applied);
    const wordsBefore = writerWordCount(Array.headNonEmpty(reports).result.ctx.blocks);

    yield* Effect.when(
      analytics
        .forAgent({
          orgId: subject.organizationId,
          circleId: Option.getOrUndefined(subject.circleId),
        })
        .capture("story_updated", {
          story_id: subject.storyId,
          reason,
          passes: reports.length,
          gate_passes: Array.filter(reports, ({ pass }) => pass._tag !== "Audience").length,
          ops_applied: applied.length,
          ops_dropped: Number.sumAll(
            Array.map(reports, (report) => validationDrops(report) + report.applied.dropped.length),
          ),
          sentences: Number.sumAll(Array.map(applied, ({ op }) => storyOpSentences(op).length)),
          citations: Array.dedupe(Array.flatMap(applied, ({ op }) => storyOpCites(op))).length,
          message_runs: Array.filter(applied, ({ op }) => op.kind === "InsertMessageRun").length,
          voice_rewritten: Array.some(reports, (report) =>
            Array.some(submittedProblems(report), ({ kind }) => kind === "voice"),
          ),
          repaired: Array.some(reports, ({ result }) => result.repaired),
          overrode_human: Array.some(applied, ({ op }) => overridesHuman(op)),
          words_before: wordsBefore,
          words_after: wordsBefore + Number.sumAll(Array.map(reports, wordsMoved)),
          model: Array.lastNonEmpty(reports).result.model,
          cost_usd: Number.sumAll(Array.map(reports, ({ result }) => result.costUsd ?? 0)),
          steps: Number.sumAll(Array.map(reports, ({ result }) => result.steps)),
          latency_ms: Math.round(
            Number.sumAll(Array.map(reports, ({ result }) => result.latencyMs)),
          ),
          $insert_id: `story_updated:${subject.storyId}:${deadlineAt}:${reason}`,
        }),
      () => Array.isNonEmptyReadonlyArray(applied),
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story update", { cause: Cause.pretty(cause) }),
  ),
);

export const captureMachinePhaseChanges = Effect.fn("stories.write.phaseChanged")(
  function* (subject: StoryWriteSubject, reports: ReadonlyArray<StoryPassReport>) {
    const analytics = yield* AnalyticsService;

    const session = analytics.forAgent({
      orgId: subject.organizationId,
      circleId: Option.getOrUndefined(subject.circleId),
    });
    const moves = Array.filterMap(reports, ({ applied }) =>
      Option.all({ move: applied.phaseMove, revisionId: applied.revisionId }),
    );

    yield* Effect.forEach(
      moves,
      ({ move, revisionId }) =>
        session.capture("story_phase_changed", {
          story_id: subject.storyId,
          from_phase: move.from,
          to_phase: move.to,
          cause: "machine",
          $insert_id: `story_phase_changed:${revisionId}`,
        }),
      { discard: true },
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story phase change", { cause: Cause.pretty(cause) }),
  ),
);

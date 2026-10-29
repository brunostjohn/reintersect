import type { StoryWriteRefreshCause } from "#stories/jobs/types";
import type { StoryPassReport } from "#stories/write/analytics";
import type { StoryRevisionReasonForWrite } from "#stories/write/applyTypes";
import { Array, Effect, Option } from "effect";
import { storyRefreshCauseName } from "#stories/jobs/contract";
import { StoryScheduling } from "#stories/scheduling";
import { applyWriterPass } from "#stories/write/apply";
import { applyReaderSetPass } from "#stories/write/applyReaders";
import { settlePassCursor } from "#stories/write/cursor";
import { StoryWriterUnavailableError } from "#stories/write/errors";
import { runWriterPass } from "#stories/write/loop";
import { loadStoryPasses } from "#stories/write/passes";
import { StoryPass } from "#stories/write/types";
import { passNeedsRetry, reportUnappliedPass, unappliedOps } from "#stories/write/unapplied";

export interface WriteStoryPassOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
  readonly reason: StoryRevisionReasonForWrite;
  readonly refreshCause: Option.Option<StoryWriteRefreshCause>;
}

export const writeStoryPass = Effect.fn("stories.write.pass")(function* ({
  organizationId,
  storyId,
  pass,
  reason,
  refreshCause,
}: WriteStoryPassOptions) {
  const scheduling = yield* StoryScheduling;

  const result = yield* runWriterPass({
    organizationId,
    storyId,
    pass,
    refreshCause: Option.filter(
      refreshCause,
      (cause) =>
        StoryPass.$is("Audience")(pass) || storyRefreshCauseName(cause) === "speakersRelabeled",
    ),
  });
  const { outcome } = result;

  if (outcome._tag === "Failed" && outcome.reason === "unavailable") {
    return yield* new StoryWriterUnavailableError({ storyId, pass: pass._tag });
  }

  yield* Effect.logWarning("The story writer gave up on a pass", {
    storyId,
    pass: pass._tag,
    reason: outcome._tag === "Failed" ? outcome.reason : null,
  }).pipe(Effect.when(() => outcome._tag === "Failed"));

  const applied = yield* StoryPass.$match(pass, {
    Audience: () => applyWriterPass({ reason, result }),
    Gate: () => applyWriterPass({ reason, result }),
    Readers: () => applyReaderSetPass({ reason, result }),
  });
  const unapplied = unappliedOps({ result, applied });

  yield* Effect.transposeMapOption(unapplied, (ops) =>
    reportUnappliedPass({ result, dropped: applied.dropped, ops: ops.length }),
  );
  yield* settlePassCursor({ result, retrying: passNeedsRetry({ result, applied }) });
  yield* Effect.transposeMapOption(applied.phaseMove, () => {
    const skipped = ({ _tag }: { readonly _tag: string }) =>
      Effect.logWarning("Couldn't ask for a story brief after a phase change", {
        storyId,
        error: _tag,
      });

    return scheduling
      .requestBrief({ organizationId })
      .pipe(
        Effect.catchTags({ RedisError: skipped, AddJobError: skipped, GetQueueError: skipped }),
      );
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.pass": pass._tag,
    "stories.write.outcome": outcome._tag,
    "stories.write.applied": applied.applied.length,
    "stories.write.dropped": applied.dropped.length,
    "stories.write.conflicted": applied.conflicted,
    "stories.write.unapplied": Option.isSome(unapplied),
    "stories.write.refresh_cause": Option.match(refreshCause, {
      onNone: () => "none",
      onSome: storyRefreshCauseName,
    }),
  });

  return { pass, result, applied };
});

export interface WriteStoryPassesOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly reason: StoryRevisionReasonForWrite;
  readonly refreshCause: Option.Option<StoryWriteRefreshCause>;
}

interface KeepAppliedOptions<E> {
  readonly reports: ReadonlyArray<StoryPassReport>;
  readonly pass: StoryPass;
  readonly error: E;
}

const keepAppliedPasses = <E>({ reports, pass, error }: KeepAppliedOptions<E>) =>
  Effect.if(
    Array.some(reports, ({ applied }) => Option.isSome(applied.revisionId)),
    {
      onTrue: () =>
        Effect.logError("A later story pass failed; kept the passes that already applied", {
          pass: pass._tag,
          error,
        }),
      onFalse: () => Effect.fail(error),
    },
  );

export const writeStoryPasses = Effect.fn("stories.write.passes")(function* ({
  organizationId,
  storyId,
  reason,
  refreshCause,
}: WriteStoryPassesOptions) {
  const passes = yield* loadStoryPasses({ organizationId, storyId });

  return yield* Effect.reduce(passes, Array.empty<StoryPassReport>(), (reports, pass) =>
    writeStoryPass({ organizationId, storyId, pass, reason, refreshCause }).pipe(
      Effect.map((report) => Array.append(reports, report)),
      Effect.catchTags({
        StoryCollabRejectedError: (error) =>
          Effect.as(keepAppliedPasses({ reports, pass, error }), reports),
        StoryCollabNotFoundError: (error) =>
          Effect.as(keepAppliedPasses({ reports, pass, error }), reports),
        StoryCollabDecodeError: (error) =>
          Effect.as(keepAppliedPasses({ reports, pass, error }), reports),
      }),
    ),
  );
});

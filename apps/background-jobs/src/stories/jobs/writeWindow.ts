import type { QuietWindow } from "#lib/jobs/quietWindow";
import type { StoryWritePayload } from "./types.ts";
import { Clock, Effect, Option } from "effect";
import {
  completeQuietWindow,
  deleteQuietWindow,
  isQuietWindowDue,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { StoryScheduling, storyWriteTimingOf } from "#stories/scheduling";
import { clearStoryWriting } from "#stories/write/mirror";
import { storyWriteWindowKey } from "./contract.ts";

export const dueStoryWindow = Effect.fn("stories.jobs.write.dueWindow")(function* (
  payload: StoryWritePayload,
) {
  const nowMs = yield* Clock.currentTimeMillis;

  const stored = yield* readQuietWindow(storyWriteWindowKey(payload.storyId));

  return Option.filter(
    stored,
    (window) => window.deadlineAt === payload.deadlineAt && isQuietWindowDue(window, nowMs),
  );
});

export interface FinishStoryWindowOptions {
  readonly payload: StoryWritePayload;
  readonly due: Option.Option<QuietWindow>;
  readonly retry: boolean;
}

export const finishStoryWindow = Effect.fn("stories.jobs.write.finishWindow")(function* ({
  payload,
  due,
  retry,
}: FinishStoryWindowOptions) {
  const scheduling = yield* StoryScheduling;

  const next = yield* Effect.transposeMapOption(due, ({ key, throughActivityId }) =>
    completeQuietWindow({
      key,
      timing: storyWriteTimingOf(payload.urgency),
      digestedThroughId: throughActivityId,
    }),
  ).pipe(Effect.map(Option.flatten));

  yield* scheduling
    .clearUrgentMark(payload.storyId)
    .pipe(Effect.when(() => Option.isSome(due) && Option.isNone(next)));

  const requeued = yield* Effect.if(retry, {
    onTrue: () => scheduling.requeueStoryWrite({ storyId: payload.storyId }),
    onFalse: () => Effect.as(scheduling.clearConflictRequeues(payload.storyId), false),
  });

  yield* Effect.logWarning(
    "Stopped retrying a story write that keeps conflicting or changing nothing; new activity restarts it",
    { storyId: payload.storyId },
  ).pipe(Effect.when(() => retry && !requeued));

  if (requeued) return;

  yield* Effect.transposeMapOption(next, ({ deadlineAt }) =>
    scheduling.scheduleStoryWindow({
      storyId: payload.storyId,
      urgency: payload.urgency,
      deadlineAt,
    }),
  );
});

export const dropOwnedStoryWindow = Effect.fn("stories.jobs.write.dropWindow")(function* (
  payload: StoryWritePayload,
) {
  const key = storyWriteWindowKey(payload.storyId);
  const stored = yield* readQuietWindow(key);

  yield* deleteQuietWindow(key).pipe(
    Effect.when(() => Option.exists(stored, (window) => window.deadlineAt === payload.deadlineAt)),
  );
});

export const releaseStoryWrite = Effect.fn("stories.jobs.write.release")(function* (
  payload: StoryWritePayload,
) {
  yield* dropOwnedStoryWindow(payload);
  yield* clearStoryWriting(payload.storyId);
  yield* Effect.logError("A story write failed for good; released its window", {
    storyId: payload.storyId,
    reason: payload.reason,
  });
});

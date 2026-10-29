import type { QuietWindow } from "#lib/jobs/quietWindow";
import type { StoryPassReport, StoryWriteSubject } from "#stories/write/analytics";
import type { StoryRevisionReasonForWrite } from "#stories/write/applyTypes";
import type { StoryWritePayload, StoryWriteRefreshCause } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Match, Option } from "effect";
import { refreshStoryActivityDays } from "#stories/activity/refresh";
import { storyStanding } from "#stories/assign/rows";
import { storiesJobsEnabled, storyWriteMinInterval } from "#stories/config";
import { wakeQuietStory } from "#stories/quiet/wake";
import { StoryScheduling } from "#stories/scheduling";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { settleWrittenStory } from "#stories/thread/settle";
import { captureMachinePhaseChanges, captureStoryUpdated } from "#stories/write/analytics";
import { clearStoryWriting, markStoryWriting, mirrorStoryWrite } from "#stories/write/mirror";
import { writeStoryPasses } from "#stories/write/run";
import { passNeedsRetry } from "#stories/write/unapplied";
import { dropOwnedStoryWindow, dueStoryWindow, finishStoryWindow } from "./writeWindow.ts";

export const STORY_WRITE_BUSY_DELAY = Duration.minutes(2);

export const storyWriterLockId = (storyId: string) => `story-writer:${storyId}`;

export interface StoryWriteTarget {
  readonly subject: StoryWriteSubject;
  readonly reason: StoryRevisionReasonForWrite;
  readonly refreshCause: Option.Option<StoryWriteRefreshCause>;
}

export interface StoryWriteGuarded extends StoryWriteTarget {
  readonly reports: ReadonlyArray<StoryPassReport>;
}

const SKIPPED = Option.none<StoryWriteGuarded>();

export interface StoryWriteGuardOptions<E, R> {
  readonly payload: StoryWritePayload;
  readonly write: (target: StoryWriteTarget) => Effect.Effect<ReadonlyArray<StoryPassReport>, E, R>;
}

const revisionReasonOf = ({ reason, urgency }: StoryWritePayload) =>
  Match.value(reason).pipe(
    Match.when(
      "window",
      (): StoryRevisionReasonForWrite => (urgency === "urgent" ? "urgent" : "scheduled"),
    ),
    Match.when("manual", (): StoryRevisionReasonForWrite => "manual"),
    Match.when("correction", (): StoryRevisionReasonForWrite => "correction"),
    Match.exhaustive,
  );

const loadLiveStory = Effect.fn("stories.jobs.write.story")(function* (storyId: string) {
  const db = yield* PrismaService;

  const story = yield* db.story.findUnique({
    where: { id: storyId },
    select: {
      organizationId: true,
      audienceKind: true,
      audienceTeamId: true,
      mergedIntoStoryId: true,
      archivedAt: true,
      dismissedAt: true,
      state: { select: { lastWrittenAt: true } },
    },
  });

  return Option.filter(Option.fromNullable(story), (row) => storyStanding(row) === "live");
});

const floorWait = Effect.fn("stories.jobs.write.floorWait")(function* (lastWrittenAt: Date | null) {
  const nowMs = yield* Clock.currentTimeMillis;
  const floor = yield* storyWriteMinInterval;

  return Option.filter(
    Option.map(
      Option.fromNullable(lastWrittenAt),
      (at) => at.getTime() + Duration.toMillis(floor) - nowMs,
    ),
    (waitMs) => waitMs > 0,
  );
});

export const guardStoryWrite = Effect.fn("stories.jobs.write.guard")(function* <E, R>({
  payload,
  write,
}: StoryWriteGuardOptions<E, R>) {
  const redis = yield* RedisClientService;
  const scheduling = yield* StoryScheduling;

  const { storyId } = payload;
  const enabled = yield* storiesJobsEnabled;
  const dropWindow = dropOwnedStoryWindow(payload).pipe(
    Effect.when(() => payload.reason === "window"),
  );

  if (!enabled) {
    yield* dropWindow;
    yield* Effect.logInfo("Stories jobs are off; skipped a story write", { storyId });

    return SKIPPED;
  }

  const live = yield* loadLiveStory(storyId);

  if (Option.isNone(live)) {
    yield* dropWindow;
    yield* Effect.logInfo("Skipped writing a story that isn't live", { storyId });

    return SKIPPED;
  }

  const story = live.value;
  const due = yield* Effect.if(payload.reason === "window", {
    onTrue: () => dueStoryWindow(payload),
    onFalse: () => Effect.succeed(Option.none<QuietWindow>()),
  });

  if (payload.reason === "window" && Option.isNone(due)) {
    yield* Effect.logDebug("A newer window owns this story write", { storyId });

    return SKIPPED;
  }

  const waitMs = yield* floorWait(story.state?.lastWrittenAt ?? null);

  if (payload.reason !== "manual" && Option.isSome(waitMs)) {
    yield* scheduling.deferStoryWrite({ payload, delay: Duration.millis(waitMs.value) });

    return SKIPPED;
  }

  const locked = yield* redis.synchronizedMutex(storyWriterLockId(storyId)).lock.pipe(
    Effect.as(true),
    Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
  );

  if (!locked) {
    yield* scheduling.deferStoryWrite({ payload, delay: STORY_WRITE_BUSY_DELAY });

    return SKIPPED;
  }

  const target: StoryWriteTarget = {
    subject: {
      organizationId: story.organizationId,
      storyId,
      circleId: Option.filter(
        Option.fromNullable(story.audienceTeamId),
        () => story.audienceKind === "circle",
      ),
    },
    reason: revisionReasonOf(payload),
    refreshCause: Option.fromNullable(payload.refreshCause),
  };

  yield* markStoryWriting(storyId);

  const reports = yield* write(target).pipe(Effect.ensuring(clearStoryWriting(storyId)));

  yield* finishStoryWindow({ payload, due, retry: Array.some(reports, passNeedsRetry) });

  return Option.some<StoryWriteGuarded>({ ...target, reports });
}, Effect.scoped);

const writeAndMirror = ({ subject, reason, refreshCause }: StoryWriteTarget) => {
  const { organizationId, storyId } = subject;

  return refreshStoryActivityDays(storyId).pipe(
    Effect.zipRight(wakeQuietStory(subject)),
    Effect.zipRight(writeStoryPasses({ organizationId, storyId, reason, refreshCause })),
    Effect.tap((reports) =>
      mirrorStoryWrite({
        organizationId,
        storyId,
        written: !Array.some(reports, passNeedsRetry),
      }),
    ),
    Effect.tap((reports) =>
      settleWrittenStory({ storyId, written: !Array.some(reports, passNeedsRetry) }),
    ),
    Effect.tap(() => requestStorySearchSyncQuietly([storyId])),
    Effect.catchTags({
      StoryCollabNotConfiguredError: () =>
        Effect.as(
          Effect.logInfo("Story collaboration isn't configured here; skipped a story write", {
            storyId,
          }),
          Array.empty<StoryPassReport>(),
        ),
      StoryCollabNotFoundError: () =>
        Effect.as(
          Effect.logWarning("The story has no document yet; skipped a write", { storyId }),
          Array.empty<StoryPassReport>(),
        ),
      StoryCollabRejectedError: ({ status }) =>
        Effect.as(
          Effect.logError("The story owner rejected a write", { storyId, status }),
          Array.empty<StoryPassReport>(),
        ),
      StoryCollabDecodeError: () =>
        Effect.as(
          Effect.logError("The story owner sent an unreadable reply", { storyId }),
          Array.empty<StoryPassReport>(),
        ),
      StoryPassStoryNotFoundError: () =>
        Effect.as(
          Effect.logInfo("The story is gone; skipped a write", { storyId }),
          Array.empty<StoryPassReport>(),
        ),
    }),
  );
};

export const runStoryWrite = Effect.fn("stories.jobs.write")(function* (
  payload: StoryWritePayload,
) {
  const written = yield* guardStoryWrite({ payload, write: writeAndMirror });

  yield* Effect.transposeMapOption(written, ({ subject, reason, reports }) =>
    Effect.all(
      [
        Effect.transposeMapOption(
          Option.liftPredicate(reports, Array.isNonEmptyReadonlyArray),
          (nonEmpty) =>
            captureStoryUpdated({
              subject,
              reason,
              deadlineAt: payload.deadlineAt,
              reports: nonEmpty,
            }),
        ),
        captureMachinePhaseChanges(subject, reports),
      ],
      { discard: true },
    ),
  );
});

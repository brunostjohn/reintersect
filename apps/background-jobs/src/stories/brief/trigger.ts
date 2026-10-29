import type { QuietWindow } from "#lib/jobs/quietWindow";
import type { RequestCreatedBriefOptions, RequestStoryBriefOptions } from "./types.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Number, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  advanceQuietWindows,
  completeQuietWindow,
  deleteQuietWindow,
  isQuietWindowDue,
  quietWindowJobKey,
  readQuietWindow,
} from "#lib/jobs/quietWindow";
import { tryRedis } from "#lib/notifications/redis";
import {
  STORY_BRIEF_CREATED_DELAY,
  STORY_BRIEF_JOB_OPTIONS,
  STORY_BRIEF_MIN_INTERVAL,
  STORY_BRIEF_PHASE_CHANGE_THRESHOLD,
  STORY_BRIEF_PHASE_COUNT_TTL,
  STORY_BRIEF_PHASE_WINDOW,
  storyBriefWindowKey,
  WRITE_STORY_BRIEF_JOB,
} from "./contract.ts";

const briefRedisKey = (organizationId: string, suffix: "phaseChanges" | "ranAt") =>
  `reintersect::stories::{${storyBriefWindowKey(organizationId)}}::${suffix}`;

interface SchedulePhaseBriefOptions {
  readonly organizationId: string;
  readonly quietDeadlineAt: number;
}

const schedulePhaseBrief = Effect.fn("stories.brief.schedulePhaseBrief")(function* ({
  organizationId,
  quietDeadlineAt,
}: SchedulePhaseBriefOptions) {
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  const ranAt = yield* tryRedis((client) => client.get(briefRedisKey(organizationId, "ranAt")));
  const runAt = Option.match(Option.flatMap(Option.fromNullable(ranAt), Number.parse), {
    onNone: () => quietDeadlineAt,
    onSome: (at) => Math.max(quietDeadlineAt, at + Duration.toMillis(STORY_BRIEF_MIN_INTERVAL)),
  });
  const windowKey = quietWindowJobKey({
    key: storyBriefWindowKey(organizationId),
    deadlineAt: quietDeadlineAt,
  });

  yield* schedule(WRITE_STORY_BRIEF_JOB, {
    payload: { organizationId, trigger: "phaseChanges", windowEndedAt: runAt, quietDeadlineAt },
    idempotencyKey: `${windowKey}-at-${runAt}`,
    delay: Math.max(0, runAt - nowMs),
    ...STORY_BRIEF_JOB_OPTIONS,
  });
});

export const requestStoryBrief = Effect.fn("stories.brief.request")(function* ({
  organizationId,
}: RequestStoryBriefOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const countKey = briefRedisKey(organizationId, "phaseChanges");
  const count = yield* tryRedis((client) => client.incr(countKey));

  yield* tryRedis((client) =>
    client.pexpire(countKey, Duration.toMillis(STORY_BRIEF_PHASE_COUNT_TTL)),
  );

  if (count < STORY_BRIEF_PHASE_CHANGE_THRESHOLD) return;

  const windows = yield* advanceQuietWindows({
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
    windows: [{ key: storyBriefWindowKey(organizationId), timing: STORY_BRIEF_PHASE_WINDOW }],
  });

  yield* Effect.forEach(
    windows,
    ({ deadlineAt }) => schedulePhaseBrief({ organizationId, quietDeadlineAt: deadlineAt }),
    { discard: true },
  );
});

export const requestCreatedBrief = Effect.fn("stories.brief.requestCreated")(function* ({
  organizationId,
  createdStoryIds,
}: RequestCreatedBriefOptions) {
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  const bucket = Math.floor(nowMs / Duration.toMillis(STORY_BRIEF_MIN_INTERVAL));
  const runAt = nowMs + Duration.toMillis(STORY_BRIEF_CREATED_DELAY);
  const skipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't ask for a story brief after detection created stories", {
      organizationId,
      error: _tag,
    });

  yield* schedule(WRITE_STORY_BRIEF_JOB, {
    payload: { organizationId, trigger: "created", windowEndedAt: runAt },
    idempotencyKey: `${organizationId}-created-${bucket}`,
    delay: Duration.toMillis(STORY_BRIEF_CREATED_DELAY),
    ...STORY_BRIEF_JOB_OPTIONS,
  }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(createdStoryIds)),
    Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }),
  );
});

export interface DueBriefWindowOptions {
  readonly organizationId: string;
  readonly quietDeadlineAt: number;
}

export const dueBriefWindow = Effect.fn("stories.brief.dueWindow")(function* ({
  organizationId,
  quietDeadlineAt,
}: DueBriefWindowOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const stored = yield* readQuietWindow(storyBriefWindowKey(organizationId));

  return Option.filter(
    stored,
    (window) => window.deadlineAt === quietDeadlineAt && isQuietWindowDue(window, nowMs),
  );
});

export interface MarkBriefRanOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
}

export const markBriefRan = Effect.fn("stories.brief.markRan")(function* ({
  organizationId,
  windowEndedAt,
}: MarkBriefRanOptions) {
  yield* tryRedis((client) =>
    client.set(
      briefRedisKey(organizationId, "ranAt"),
      String(windowEndedAt),
      "PX",
      Duration.toMillis(STORY_BRIEF_MIN_INTERVAL),
    ),
  );
  yield* tryRedis((client) => client.del(briefRedisKey(organizationId, "phaseChanges")));
});

export interface FinishBriefWindowOptions {
  readonly organizationId: string;
  readonly due: Option.Option<QuietWindow>;
}

export const finishBriefWindow = Effect.fn("stories.brief.finishWindow")(function* ({
  organizationId,
  due,
}: FinishBriefWindowOptions) {
  const next = yield* Effect.transposeMapOption(due, ({ key, throughActivityId }) =>
    completeQuietWindow({
      key,
      timing: STORY_BRIEF_PHASE_WINDOW,
      digestedThroughId: throughActivityId,
    }),
  ).pipe(Effect.map(Option.flatten));

  yield* Effect.transposeMapOption(next, ({ deadlineAt }) =>
    schedulePhaseBrief({ organizationId, quietDeadlineAt: deadlineAt }),
  );
});

export const dropBriefWindow = (organizationId: string) =>
  deleteQuietWindow(storyBriefWindowKey(organizationId));

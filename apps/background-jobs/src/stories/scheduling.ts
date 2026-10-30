import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { WindowUrgency } from "#stories/assign/types";
import type { RequestStoryBriefOptions } from "#stories/brief/types";
import type {
  AssignStoryUnitsOptions,
  DeferStoryWriteOptions,
  MarkStoryDirtyOptions,
  RequestAgentRunOptions,
  RequestDetectionOptions,
  RequestEvidencePurgeOptions,
  RequestMergeOptions,
  RequestStoryWriteOptions,
  RequeueStoryWriteOptions,
  ScheduleStoryWindowOptions,
} from "#stories/jobs/types";
import type { RequestRegateOptions } from "#stories/regate/types";
import type { StoryDetectionTrigger } from "#stories/themes/types";
import { createUlid } from "@reintersect/database/ulid";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Match, pipe, Record, Schema } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  advanceQuietWindows,
  type QuietWindowTiming,
  quietWindowJobKey,
} from "#lib/jobs/quietWindow";
import { tryRedis } from "#lib/notifications/redis";
import { requestStoryBrief } from "#stories/brief/trigger";
import {
  RECORD_STORY_EDIT_JOB,
  STORY_EDIT_RECORD_JOB_OPTIONS,
  storyEditKey,
} from "#stories/edits/contract";
import {
  ASSIGN_STORY_UNITS_JOB,
  DETECT_STORY_THEMES_JOB,
  MERGE_STORIES_JOB,
  RUN_STORY_AGENT_REQUEST_JOB,
  STORY_AGENT_RUN_JOB_OPTIONS,
  STORY_ASSIGN_CHUNK,
  STORY_ASSIGN_JOB_OPTIONS,
  STORY_DETECT_JOB_OPTIONS,
  STORY_MERGE_JOB_OPTIONS,
  STORY_SWEEP_JOB_OPTIONS,
  STORY_WRITE_JOB_OPTIONS,
  STORY_WRITE_URGENT_WINDOW,
  STORY_WRITE_WINDOW,
  SWEEP_STORY_UNITS_JOB,
  storyRefreshCauseKey,
  storyWriteWindowKey,
  WRITE_STORY_JOB,
} from "#stories/jobs/contract";
import { scheduleEvidencePurge } from "#stories/purge/requests";
import { scheduleRegate } from "#stories/regate/requests";
import { scheduleStorySearchSync } from "#stories/searchSync";

export const STORY_MANUAL_REQUEST_BUCKET = Duration.minutes(1);

export const STORY_POOL_DETECTION_BUCKET = Duration.minutes(30);

export const STORY_NIGHTLY_DETECTION_BUCKET = Duration.days(1);

export const STORY_IMPORT_DETECTION_BUCKET = Duration.minutes(15);

export const STORY_SWEEP_BUCKET = Duration.minutes(5);

export const STORY_SWEEP_CONTINUE_DELAY = Duration.seconds(5);

const STORY_SCHEDULE_CONCURRENCY = 4;

export const STORY_WRITE_REQUEUE_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.minutes(2),
  maximumDuration: Duration.minutes(2),
};

const bucketOf = (nowMs: number, size: Duration.Duration) =>
  Math.floor(nowMs / Duration.toMillis(size));

export const STORY_WRITE_MAX_CONFLICT_REQUEUES = 3;

const REQUEUE_COUNT_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
redis.call("PEXPIRE", KEYS[1], ARGV[1])
return count
`;

const urgentMarkKey = (storyId: string) =>
  `reintersect::stories::{${storyWriteWindowKey(storyId)}}::urgent`;

const requeueCountKey = (storyId: string) =>
  `reintersect::stories::{${storyWriteWindowKey(storyId)}}::requeues`;

export const storyWriteTimingOf = (urgency: WindowUrgency) =>
  urgency === "urgent" ? STORY_WRITE_URGENT_WINDOW : STORY_WRITE_WINDOW;

const detectionBucket = (trigger: StoryDetectionTrigger) =>
  Match.value(trigger).pipe(
    Match.when("pool", () => STORY_POOL_DETECTION_BUCKET),
    Match.whenOr("nightly", "backfill", () => STORY_NIGHTLY_DETECTION_BUCKET),
    Match.when("import", () => STORY_IMPORT_DETECTION_BUCKET),
    Match.exhaustive,
  );

export class StoryScheduling extends Effect.Service<StoryScheduling>()(
  "@reintersect/background-jobs/stories/StoryScheduling",
  {
    dependencies: [BackgroundJobs.Default, RedisClientService.Default],

    effect: Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;
      const redis = yield* RedisClientService;

      const stickyUrgency = ({ storyId, urgency }: MarkStoryDirtyOptions) =>
        Effect.if(urgency === "urgent", {
          onTrue: () =>
            tryRedis((client) =>
              client.set(
                urgentMarkKey(storyId),
                "1",
                "PX",
                Duration.toMillis(STORY_WRITE_URGENT_WINDOW.maximumDuration),
              ),
            ).pipe(Effect.as<WindowUrgency>("urgent")),
          onFalse: () =>
            tryRedis((client) => client.exists(urgentMarkKey(storyId))).pipe(
              Effect.map((marks): WindowUrgency => (marks > 0 ? "urgent" : "normal")),
            ),
        }).pipe(Effect.provideService(RedisClientService, redis));

      return {
        markStoryDirty: Effect.fn("stories.schedule.markStoryDirty")(function* (
          options: MarkStoryDirtyOptions,
        ) {
          const nowMs = yield* Clock.currentTimeMillis;

          const urgency = yield* stickyUrgency(options);
          const key = storyWriteWindowKey(options.storyId);

          yield* tryRedis((client) => client.del(requeueCountKey(options.storyId))).pipe(
            Effect.provideService(RedisClientService, redis),
          );

          const windows = yield* advanceQuietWindows({
            activity: { id: createUlid(nowMs), occurredAt: nowMs },
            windows: [{ key, timing: storyWriteTimingOf(urgency) }],
          }).pipe(Effect.provideService(RedisClientService, redis));

          yield* Effect.forEach(
            windows,
            ({ deadlineAt }) =>
              schedule(WRITE_STORY_JOB, {
                payload: { storyId: options.storyId, reason: "window", urgency, deadlineAt },
                idempotencyKey: quietWindowJobKey({ key, deadlineAt }),
                delay: Math.max(0, deadlineAt - nowMs),
                ...STORY_WRITE_JOB_OPTIONS,
              }),
            { discard: true },
          );
        }),
        scheduleStoryWindow: Effect.fn("stories.schedule.scheduleStoryWindow")(function* ({
          storyId,
          urgency,
          deadlineAt,
        }: ScheduleStoryWindowOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          yield* schedule(WRITE_STORY_JOB, {
            payload: { storyId, reason: "window", urgency, deadlineAt },
            idempotencyKey: quietWindowJobKey({ key: storyWriteWindowKey(storyId), deadlineAt }),
            delay: Math.max(0, deadlineAt - nowMs),
            ...STORY_WRITE_JOB_OPTIONS,
          });
        }),
        deferStoryWrite: Effect.fn("stories.schedule.deferStoryWrite")(function* ({
          payload,
          delay,
        }: DeferStoryWriteOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          const runAt = nowMs + Duration.toMillis(delay);

          yield* schedule(WRITE_STORY_JOB, {
            payload,
            idempotencyKey: `${quietWindowJobKey({
              key: storyWriteWindowKey(payload.storyId),
              deadlineAt: payload.deadlineAt,
            })}-${payload.reason}-at-${runAt}`,
            delay: Duration.toMillis(delay),
            ...STORY_WRITE_JOB_OPTIONS,
          });
        }),
        requeueStoryWrite: Effect.fn("stories.schedule.requeueStoryWrite")(function* ({
          storyId,
        }: RequeueStoryWriteOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          const requeues = yield* tryRedis((client) =>
            client.eval(
              REQUEUE_COUNT_SCRIPT,
              1,
              requeueCountKey(storyId),
              Duration.toMillis(STORY_WRITE_WINDOW.maximumDuration),
            ),
          ).pipe(
            Effect.flatMap((count) => Effect.orDie(Schema.decodeUnknown(Schema.Number)(count))),
            Effect.provideService(RedisClientService, redis),
          );

          if (requeues > STORY_WRITE_MAX_CONFLICT_REQUEUES) return false;

          const key = storyWriteWindowKey(storyId);
          const windows = yield* advanceQuietWindows({
            activity: { id: createUlid(nowMs), occurredAt: nowMs },
            windows: [{ key, timing: STORY_WRITE_REQUEUE_WINDOW }],
          }).pipe(Effect.provideService(RedisClientService, redis));

          yield* Effect.forEach(
            windows,
            ({ deadlineAt }) =>
              schedule(WRITE_STORY_JOB, {
                payload: { storyId, reason: "window", urgency: "normal", deadlineAt },
                idempotencyKey: quietWindowJobKey({ key, deadlineAt }),
                delay: Math.max(0, deadlineAt - nowMs),
                ...STORY_WRITE_JOB_OPTIONS,
              }),
            { discard: true },
          );

          return true;
        }),
        clearConflictRequeues: (storyId: string) =>
          tryRedis((client) => client.del(requeueCountKey(storyId))).pipe(
            Effect.asVoid,
            Effect.provideService(RedisClientService, redis),
          ),
        clearUrgentMark: (storyId: string) =>
          tryRedis((client) => client.del(urgentMarkKey(storyId))).pipe(
            Effect.asVoid,
            Effect.provideService(RedisClientService, redis),
          ),
        requestStoryWrite: Effect.fn("stories.schedule.requestStoryWrite")(function* ({
          storyId,
          reason,
          refreshCause,
        }: RequestStoryWriteOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          yield* schedule(WRITE_STORY_JOB, {
            payload: {
              storyId,
              reason,
              urgency: "urgent",
              deadlineAt: nowMs,
              ...(refreshCause === undefined ? {} : { refreshCause }),
            },
            idempotencyKey: Array.join(
              [
                storyId,
                reason,
                ...Array.map(Array.fromNullable(refreshCause), storyRefreshCauseKey),
                `${bucketOf(nowMs, STORY_MANUAL_REQUEST_BUCKET)}`,
              ],
              "-",
            ),
            ...STORY_WRITE_JOB_OPTIONS,
          });
        }),
        requestDetection: Effect.fn("stories.schedule.requestDetection")(function* ({
          organizationId,
          roomKey,
          trigger,
        }: RequestDetectionOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          const bucket = bucketOf(nowMs, detectionBucket(trigger));

          yield* schedule(DETECT_STORY_THEMES_JOB, {
            payload: { organizationId, roomKey, trigger },
            idempotencyKey: `${organizationId}-${roomKey}-${trigger}-${bucket}`,
            ...STORY_DETECT_JOB_OPTIONS,
          });
        }),
        requestEvidencePurge: (options: RequestEvidencePurgeOptions) =>
          scheduleEvidencePurge(options).pipe(Effect.provideService(BackgroundJobs, schedule)),
        requestRegate: (options: RequestRegateOptions) =>
          scheduleRegate(options).pipe(Effect.provideService(BackgroundJobs, schedule)),
        requestStorySearchSync: (storyId: string) =>
          scheduleStorySearchSync(storyId).pipe(Effect.provideService(BackgroundJobs, schedule)),
        requestBrief: (options: RequestStoryBriefOptions) =>
          requestStoryBrief(options).pipe(
            Effect.provideService(BackgroundJobs, schedule),
            Effect.provideService(RedisClientService, redis),
          ),
        requestAgentRun: Effect.fn("stories.schedule.requestAgentRun")(
          ({ runId, action }: RequestAgentRunOptions) =>
            schedule(RUN_STORY_AGENT_REQUEST_JOB, {
              payload: { runId, action },
              idempotencyKey: `${runId}-${action}`,
              ...STORY_AGENT_RUN_JOB_OPTIONS,
            }).pipe(Effect.asVoid),
        ),
        requestEditRecord: Effect.fn("stories.schedule.requestEditRecord")(
          (session: StoryHumanEditSession) =>
            schedule(RECORD_STORY_EDIT_JOB, {
              payload: { session },
              idempotencyKey: storyEditKey(session),
              ...STORY_EDIT_RECORD_JOB_OPTIONS,
            }).pipe(Effect.asVoid),
        ),
        requestMerge: Effect.fn("stories.schedule.requestMerge")(function* ({
          organizationId,
          storyId,
          intoStoryId,
          requestedByMemberId,
        }: RequestMergeOptions) {
          const nowMs = yield* Clock.currentTimeMillis;

          yield* schedule(MERGE_STORIES_JOB, {
            payload: { organizationId, storyId, intoStoryId, requestedByMemberId },
            idempotencyKey: `${storyId}-${intoStoryId}-${createUlid(nowMs)}`,
            ...STORY_MERGE_JOB_OPTIONS,
          });
        }),
        assignUnits: ({ organizationId, units }: AssignStoryUnitsOptions) =>
          Effect.forEach(
            pipe(
              units,
              Array.groupBy(({ roomKey }) => roomKey),
              Record.toEntries,
              Array.flatMap(([roomKey, rows]) =>
                Array.map(
                  Array.chunksOf(
                    Array.dedupe(Array.map(rows, ({ unitKey }) => unitKey)),
                    STORY_ASSIGN_CHUNK,
                  ),
                  (unitKeys) => ({ roomKey, unitKeys }),
                ),
              ),
            ),
            ({ roomKey, unitKeys }) =>
              schedule(ASSIGN_STORY_UNITS_JOB, {
                payload: { organizationId, roomKey, unitKeys },
                ...STORY_ASSIGN_JOB_OPTIONS,
              }),
            { discard: true },
          ),
        sweepOrganizations: Effect.fn("stories.schedule.sweepOrganizations")(function* (
          organizationIds: ReadonlyArray<string>,
        ) {
          const nowMs = yield* Clock.currentTimeMillis;

          const bucket = bucketOf(nowMs, STORY_SWEEP_BUCKET);

          yield* Effect.forEach(
            Array.dedupe(organizationIds),
            (organizationId) =>
              schedule(SWEEP_STORY_UNITS_JOB, {
                payload: { organizationId },
                idempotencyKey: `${organizationId}-${bucket}`,
                ...STORY_SWEEP_JOB_OPTIONS,
              }),
            { concurrency: STORY_SCHEDULE_CONCURRENCY, discard: true },
          );
        }),
        continueSweep: Effect.fn("stories.schedule.continueSweep")(function* (
          organizationId: string,
        ) {
          const nowMs = yield* Clock.currentTimeMillis;

          yield* schedule(SWEEP_STORY_UNITS_JOB, {
            payload: { organizationId },
            idempotencyKey: `${organizationId}-more-${nowMs}`,
            delay: Duration.toMillis(STORY_SWEEP_CONTINUE_DELAY),
            ...STORY_SWEEP_JOB_OPTIONS,
          });
        }),
      };
    }),
  },
) {}

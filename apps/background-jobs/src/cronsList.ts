import type { JobSchedulerTemplateOptions } from "bullmq";
import type { JobDefinitions } from "#jobDefinitionsList";
import { GRANOLA_POLL_INTERVAL } from "@reintersect/effect/services";
import { Cron, DateTime, Duration, type Schema } from "effect";
import { IS_LOCAL_DEVELOPMENT } from "#instrumentEnvironment";

interface DailyAtOptions {
  readonly hour: number;
  readonly minute: number;
  readonly timeZone: string;
}

interface CronBackoffOptions {
  readonly delay: number;
  readonly jitter?: number;
  readonly type: "exponential" | "fixed";
}

type CronJobOptions = Omit<JobSchedulerTemplateOptions, "backoff"> & {
  readonly backoff?: number | CronBackoffOptions;
};

interface EveryHoursOptions {
  readonly hours: number;
  readonly minute: number;
  readonly timeZone: string;
}

const everyHours = ({ hours, minute, timeZone }: EveryHoursOptions) => ({
  cron: Cron.make({
    days: [],
    hours: Array.from({ length: Math.ceil(24 / hours) }, (_, index) => index * hours),
    minutes: [minute],
    months: [],
    tz: DateTime.zoneUnsafeMakeNamed(timeZone),
    weekdays: [],
  }),
  pattern: `${minute} */${hours} * * *`,
  timeZone,
});

interface EveryMinutesOptions {
  readonly minutes: number;
  readonly timeZone: string;
}

const everyMinutes = ({ minutes, timeZone }: EveryMinutesOptions) => {
  const startingMinutes = Array.from(
    { length: Math.ceil(60 / minutes) },
    (_, index) => index * minutes,
  );

  return {
    cron: Cron.make({
      days: [],
      hours: [],
      minutes: startingMinutes,
      months: [],
      tz: DateTime.zoneUnsafeMakeNamed(timeZone),
      weekdays: [],
    }),
    pattern: `${startingMinutes.join(",")} * * * *`,
    timeZone,
  };
};

const dailyAt = ({ hour, minute, timeZone }: DailyAtOptions) => ({
  cron: Cron.make({
    days: [],
    hours: [hour],
    minutes: [minute],
    months: [],
    tz: DateTime.zoneUnsafeMakeNamed(timeZone),
    weekdays: [],
  }),
  pattern: `${minute} ${hour} * * *`,
  timeZone,
});

interface WeeklyAtOptions extends DailyAtOptions {
  readonly weekday: number;
}

const weeklyAt = ({ weekday, hour, minute, timeZone }: WeeklyAtOptions) => ({
  cron: Cron.make({
    days: [],
    hours: [hour],
    minutes: [minute],
    months: [],
    tz: DateTime.zoneUnsafeMakeNamed(timeZone),
    weekdays: [weekday],
  }),
  pattern: `${minute} ${hour} * * ${weekday}`,
  timeZone,
});

type CronJobEntryFor<Job extends JobDefinitions> = Job extends JobDefinitions
  ? {
      readonly jobId: Job["id"];
      readonly manualRunPayload?: Schema.Schema.Type<Job["payload"]>;
      readonly monitorInLocalDevelopment?: boolean;
      readonly opts?: CronJobOptions;
      readonly payload: Schema.Schema.Type<Job["payload"]>;
      readonly schedule:
        | ReturnType<typeof dailyAt>
        | ReturnType<typeof everyHours>
        | ReturnType<typeof everyMinutes>
        | ReturnType<typeof weeklyAt>;
      readonly schedulerId: string;
    }
  : never;

export type CronJobEntry = CronJobEntryFor<JobDefinitions>;

const NIGHTLY_CRON_OPTIONS = {
  attempts: 6,
  backoff: { delay: 60_000, jitter: 0.2, type: "exponential" },
} as const satisfies JobSchedulerTemplateOptions;

const NIGHTLY_TIME_ZONE = "America/Los_Angeles";

const CIRCLE_AGENT_SWEEP_CRON_OPTIONS = {
  attempts: 3,
  backoff: { delay: 5000, jitter: 0.2, type: "exponential" },
} as const satisfies JobSchedulerTemplateOptions;

const frequentCrons = [
  {
    jobId: "recover-backfills",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "recover-backfills-frequent",
  },
  {
    jobId: "process-poll-closures",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "process-poll-closures-minutely",
  },
  {
    jobId: "scan-agent-initiations",
    manualRunPayload: { forceAllHours: true },
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { forceAllHours: false },
    schedule: everyHours({ hours: 1, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "scan-agent-initiations-hourly",
  },
  {
    jobId: "scan-overdue-counterpart-promises",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "scan-overdue-counterpart-promises-hourly",
  },
  {
    jobId: "scan-overdue-external-promises",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 20, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "scan-overdue-external-promises-hourly",
  },
  {
    jobId: "refresh-integration-tokens",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "refresh-integration-tokens-half-hourly",
  },
  {
    jobId: "sweep-stale-queued-messages",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-stale-queued-messages-frequent",
  },
  {
    jobId: "sweep-pending-task-continuations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-pending-task-continuations-frequent",
  },
  {
    jobId: "sweep-stale-generations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-stale-generations-frequent",
  },
  {
    jobId: "drop-abandoned-staged-messages",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "drop-abandoned-staged-messages-frequent",
  },
  {
    jobId: "reconcile-calls",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 2, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reconcile-calls-frequent",
  },
  {
    jobId: "force-release-stuck-generations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "force-release-stuck-generations-frequent",
  },
  {
    jobId: "expire-stuck-app-invocations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "expire-stuck-app-invocations-frequent",
  },
  {
    jobId: "poll-granola-notes",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({
      minutes: Duration.toMinutes(GRANOLA_POLL_INTERVAL),
      timeZone: NIGHTLY_TIME_ZONE,
    }),
    schedulerId: "poll-granola-notes-frequent",
  },
  {
    jobId: "resolve-connector-resources",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "resolve-connector-resources-frequent",
  },
  {
    jobId: "deleted-file-cleanup",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 6, minute: 20, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "deleted-file-cleanup-six-hourly",
  },
  {
    jobId: "reconcile-video-assets",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 2, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reconcile-video-assets-frequent",
  },
  {
    jobId: "chat-import-sweep",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "chat-import-sweep-hourly",
  },
  {
    jobId: "sweep-model-limit-schedules",
    manualRunPayload: { forceDue: true },
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { forceDue: false },
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-model-limit-schedules",
  },
  {
    jobId: "connect-prune",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 25, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-prune-hourly",
  },
  {
    jobId: "connect-viewer-session-prune",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 35, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-viewer-session-prune-hourly",
  },
  {
    jobId: "connect-gone-sweep",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-gone-sweep-frequent",
  },
  {
    jobId: "connect-lapse-revoke",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 40, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-lapse-revoke-hourly",
  },
  {
    jobId: "connect-conversion-transitions",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 55, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-conversion-transitions-hourly",
  },
  {
    jobId: "sweep-chat-structuring",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-chat-structuring-frequent",
  },
  {
    jobId: "sweep-story-units",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-story-units-frequent",
  },
  {
    jobId: "sweep-story-citations",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 15, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-story-citations-frequent",
  },
  {
    jobId: "sweep-dm-extras",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-dm-extras-frequent",
  },
  {
    jobId: "sweep-activity",
    opts: { attempts: 3, backoff: { delay: 2000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-activity-frequent",
  },
  {
    jobId: "sweep-pending-voice-memos",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-pending-voice-memos-frequent",
  },
  {
    jobId: "mcp-tool-snapshot-sweep",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 35, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "mcp-tool-snapshot-sweep-hourly",
  },
  {
    jobId: "integration-block-pending-sweep",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 15, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "integration-block-pending-sweep-hourly",
  },
  {
    jobId: "integration-block-image-sweep",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 45, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "integration-block-image-sweep-hourly",
  },
  {
    jobId: "sweep-hosted-repositories",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 50, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-hosted-repositories-hourly",
  },
  {
    jobId: "sweep-circle-agent-routines",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-routines-minutely",
  },
  {
    jobId: "sweep-circle-agent-watches",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-watches-frequent",
  },
  {
    jobId: "sweep-circle-agent-notes",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-notes-frequent",
  },
  {
    jobId: "sweep-workspace-model-pools",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-workspace-model-pools-frequent",
  },
  {
    jobId: "score-proactive-outcomes",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "score-proactive-outcomes-hourly",
  },
] as const satisfies ReadonlyArray<CronJobEntry>;

export const nightlyCrons = [
  {
    jobId: "delete-expired-message-board-activity",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "delete-expired-message-board-activity-nightly",
  },
  {
    jobId: "pending-file-cleanup",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 35, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "pending-file-cleanup-nightly",
  },
  {
    jobId: "delete-expired-notifications",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 45, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "delete-expired-notifications-nightly",
  },
  {
    jobId: "sweep-expired-coding-sandboxes",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 50, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-expired-coding-sandboxes-nightly",
  },
  {
    jobId: "gc-voiceprints",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 55, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "gc-voiceprints-nightly",
  },
  {
    jobId: "reindex-posts-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-posts-in-meilisearch-nightly",
  },
  {
    jobId: "write-story-brief",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { trigger: "nightly" },
    schedule: dailyAt({ hour: 21, minute: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "write-story-brief-nightly",
  },
  {
    jobId: "reindex-comments-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 15, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-comments-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-circles-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-circles-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-members-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 45, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-members-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-stories-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 50, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-stories-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-decisions-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-decisions-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-memories-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 15, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-memories-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-entities-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 20, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-entities-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-agent-messages-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 25, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-agent-messages-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-agent-conversations-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 28, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-agent-conversations-in-meilisearch-nightly",
  },
  {
    jobId: "sweep-repository-memory-availability",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-repository-memory-availability-nightly",
  },
  {
    jobId: "reindex-calls-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 33, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-calls-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-direct-messages-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 36, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-direct-messages-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-assets-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 40, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-assets-in-meilisearch-nightly",
  },
  {
    jobId: "consolidate-agent-memory",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 45, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "consolidate-agent-memory-nightly",
  },
  {
    jobId: "reindex-links-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 50, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-links-in-meilisearch-nightly",
  },
  {
    jobId: "reindex-app-objects-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 55, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-app-objects-in-meilisearch-nightly",
  },
  {
    jobId: "sync-connector-tool-catalog",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { onlyWhenEmpty: false },
    schedule: dailyAt({ hour: 22, minute: 58, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sync-connector-tool-catalog-nightly",
  },
  {
    jobId: "reconcile-image-transforms",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { drain: false },
    schedule: dailyAt({ hour: 23, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reconcile-image-transforms-nightly",
  },
  {
    jobId: "connect-chat-roster-reconcile",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { unsyncedOnly: false },
    schedule: dailyAt({ hour: 23, minute: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "connect-chat-roster-reconcile-nightly",
  },
  {
    jobId: "consolidate-circle-structure",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 23, minute: 20, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "consolidate-circle-structure-nightly",
  },
  {
    jobId: "prune-app-delivery-payloads",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 23, minute: 20, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "prune-app-delivery-payloads-nightly",
  },
  {
    jobId: "detect-story-themes",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { trigger: "nightly" },
    schedule: dailyAt({ hour: 23, minute: 25, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "detect-story-themes-nightly",
  },
  {
    jobId: "extract-circle-chat-smalltalk-memory",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { trigger: "sweep" },
    schedule: dailyAt({ hour: 23, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "extract-circle-chat-smalltalk-memory-nightly",
  },
  {
    jobId: "check-story-source-gates",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 23, minute: 35, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "check-story-source-gates-nightly",
  },
  {
    jobId: "propose-circle-statuses",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: weeklyAt({ weekday: 0, hour: 23, minute: 40, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "propose-circle-statuses-weekly",
  },
  {
    jobId: "export-structuring-training-data",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 23, minute: 50, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "export-structuring-training-data-nightly",
  },
  {
    jobId: "distill-stories",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 23, minute: 55, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "distill-stories-nightly",
  },
] as const satisfies ReadonlyArray<CronJobEntry>;

export const localDevelopmentCrons = [
  {
    jobId: "recover-backfills",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "recover-backfills-frequent",
  },
  {
    jobId: "process-poll-closures",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "process-poll-closures-minutely",
  },
  {
    jobId: "sweep-stale-queued-messages",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-stale-queued-messages-frequent",
  },
  {
    jobId: "sweep-pending-task-continuations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-pending-task-continuations-frequent",
  },
  {
    jobId: "sweep-stale-generations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-stale-generations-frequent",
  },
  {
    jobId: "force-release-stuck-generations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "force-release-stuck-generations-frequent",
  },
  {
    jobId: "expire-stuck-app-invocations",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "expire-stuck-app-invocations-frequent",
  },
  {
    jobId: "resolve-connector-resources",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "resolve-connector-resources-frequent",
  },
  {
    jobId: "reconcile-video-assets",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 2, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reconcile-video-assets-frequent",
  },
  {
    jobId: "sweep-model-limit-schedules",
    manualRunPayload: { forceDue: true },
    opts: NIGHTLY_CRON_OPTIONS,
    payload: { forceDue: false },
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-model-limit-schedules",
  },
  {
    jobId: "sweep-chat-structuring",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-chat-structuring-frequent",
  },
  {
    jobId: "sweep-activity",
    opts: { attempts: 3, backoff: { delay: 2000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-activity-frequent",
  },
  {
    jobId: "sweep-circle-agent-routines",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 1, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-routines-minutely",
  },
  {
    jobId: "sweep-circle-agent-watches",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-watches-frequent",
  },
  {
    jobId: "sweep-circle-agent-notes",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-circle-agent-notes-frequent",
  },
  {
    jobId: "sweep-workspace-model-pools",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-workspace-model-pools-frequent",
  },
  {
    jobId: "score-proactive-outcomes",
    opts: CIRCLE_AGENT_SWEEP_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 30, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "score-proactive-outcomes-hourly",
  },
  {
    jobId: "sweep-pending-voice-memos",
    opts: { attempts: 3, backoff: { delay: 5000, jitter: 0.2, type: "exponential" } },
    payload: {},
    schedule: everyMinutes({ minutes: 10, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "sweep-pending-voice-memos-frequent",
  },
] as const satisfies ReadonlyArray<CronJobEntry>;

export const scheduledCrons = [
  ...frequentCrons,
  ...nightlyCrons,
] as const satisfies ReadonlyArray<CronJobEntry>;

export const crons = IS_LOCAL_DEVELOPMENT ? localDevelopmentCrons : scheduledCrons;

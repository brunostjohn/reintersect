import type { JobSchedulerTemplateOptions } from "bullmq";
import type { Jobs } from "#jobsList";
import { Cron, DateTime, type Schema } from "effect";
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

type CronJobEntryFor<Job extends Jobs> = Job extends Jobs
  ? {
      readonly jobId: Job["id"];
      readonly monitorInLocalDevelopment?: boolean;
      readonly opts?: CronJobOptions;
      readonly payload: Schema.Schema.Type<Job["payload"]>;
      readonly schedule: ReturnType<typeof dailyAt> | ReturnType<typeof everyHours>;
      readonly schedulerId: string;
    }
  : never;

export type CronJobEntry = CronJobEntryFor<Jobs>;

const NIGHTLY_CRON_OPTIONS = {
  attempts: 6,
  backoff: { delay: 60_000, jitter: 0.2, type: "exponential" },
} as const satisfies JobSchedulerTemplateOptions;

const NIGHTLY_TIME_ZONE = "America/Los_Angeles";

export const hourlyCrons = [
  {
    jobId: "refresh-integration-tokens",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: everyHours({ hours: 1, minute: 5, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "refresh-integration-tokens-hourly",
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
    jobId: "delete-expired-notifications",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 20, minute: 45, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "delete-expired-notifications-nightly",
  },
  {
    jobId: "reindex-posts-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 21, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-posts-in-meilisearch-nightly",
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
    jobId: "reindex-decisions-in-meilisearch",
    opts: NIGHTLY_CRON_OPTIONS,
    payload: {},
    schedule: dailyAt({ hour: 22, minute: 0, timeZone: NIGHTLY_TIME_ZONE }),
    schedulerId: "reindex-decisions-in-meilisearch-nightly",
  },
] as const satisfies ReadonlyArray<CronJobEntry>;

export const localDevelopmentCrons = [] as const satisfies ReadonlyArray<CronJobEntry>;

export const scheduledCrons = [
  ...hourlyCrons,
  ...nightlyCrons,
] as const satisfies ReadonlyArray<CronJobEntry>;

export const crons = IS_LOCAL_DEVELOPMENT ? localDevelopmentCrons : scheduledCrons;

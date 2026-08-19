import type { JobSchedulerJson, JobSchedulerTemplateOptions } from "bullmq";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { type CronJobEntry, crons, localDevelopmentCrons, nightlyCrons } from "#cronsList";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { type JobIds, jobs } from "#jobsList";
import { CronSchedulerLive, reconcileCronSchedulers } from "./cronScheduler";

interface RecordedUpsert {
  readonly jobId: string;
  readonly repeat: { readonly pattern?: string; readonly tz?: string };
  readonly schedulerId: string;
  readonly template?: {
    readonly data?: Record<string, unknown>;
    readonly name?: string;
    readonly opts?: JobSchedulerTemplateOptions;
  };
}

interface FakeSchedulerOptions {
  readonly failUpsertFor?: string;
  readonly initialSchedulers?: Readonly<Record<string, ReadonlyArray<JobSchedulerJson<unknown>>>>;
}

const schedulerForEntry = (
  entry: CronJobEntry,
  next = Date.now() + 60_000,
): JobSchedulerJson<unknown> => ({
  key: entry.schedulerId,
  name: entry.schedulerId,
  next,
  pattern: entry.schedule.pattern,
  template: {
    data: {
      cron: {
        ...(entry.monitorInLocalDevelopment ? { monitorInLocalDevelopment: true } : {}),
        pattern: entry.schedule.pattern,
        schedulerId: entry.schedulerId,
        tz: entry.schedule.timeZone,
      },
      id: entry.schedulerId,
      jobId: entry.jobId,
      payload: entry.payload,
      timestamp: 0,
    },
    opts: {
      ...entry.opts,
      telemetry: { omitContext: true },
    },
  },
  tz: entry.schedule.timeZone,
});

const makeFakeBackgroundJobs = (options: FakeSchedulerOptions = {}) => {
  const upserts: RecordedUpsert[] = [];
  const removed: Array<{ readonly jobId: string; readonly schedulerId: string }> = [];
  const schedulers = new Map(
    jobs.map((job) => [
      job.id,
      new Map(
        (options.initialSchedulers?.[job.id] ?? []).map((scheduler) => [scheduler.key, scheduler]),
      ),
    ]),
  );
  const queues = new Map(
    jobs.map((job) => [
      job.id,
      {
        getJobSchedulers: vi.fn(() =>
          Promise.resolve(Array.from(schedulers.get(job.id)?.values() ?? [])),
        ),
        removeJobScheduler: vi.fn((schedulerId: string) => {
          const didRemove = schedulers.get(job.id)?.delete(schedulerId) ?? false;
          if (didRemove) removed.push({ jobId: job.id, schedulerId });
          return Promise.resolve(didRemove);
        }),
        upsertJobScheduler: vi.fn(
          (
            schedulerId: string,
            repeat: RecordedUpsert["repeat"],
            template?: RecordedUpsert["template"],
          ) => {
            if (options.failUpsertFor === job.id) {
              return Promise.reject(new Error("Redis unavailable"));
            }
            upserts.push({ jobId: job.id, repeat, schedulerId, template });
            schedulers.get(job.id)?.set(schedulerId, {
              key: schedulerId,
              name: template?.name ?? schedulerId,
              next: Date.now() + 60_000,
              pattern: repeat.pattern,
              template,
              tz: repeat.tz,
            });
            return Promise.resolve({});
          },
        ),
      },
    ]),
  );
  const scheduleJob = vi.fn(() => Effect.dieMessage("Scheduling is not used by this fixture"));
  const service = Object.assign(scheduleJob, {
    getQueue: Effect.fn("backgroundJobs.getQueue.cronTest")((jobId: JobIds) =>
      Effect.succeed(queues.get(jobId) as never),
    ),
    scheduleJob,
  }) as unknown as BackgroundJobs;

  return {
    layer: Layer.succeed(BackgroundJobs, service),
    removed,
    upserts,
  };
};

describe("CronSchedulerLive", () => {
  it.effect("upserts every registry entry with its schedule and worker payload", () => {
    const fixture = makeFakeBackgroundJobs();

    return Effect.gen(function* () {
      yield* Layer.build(CronSchedulerLive).pipe(Effect.scoped);

      expect(fixture.upserts).toHaveLength(crons.length);
      expect(fixture.upserts).toEqual(
        expect.arrayContaining(
          crons.map((entry) =>
            expect.objectContaining({
              jobId: entry.jobId,
              repeat: { pattern: entry.schedule.pattern, tz: entry.schedule.timeZone },
              schedulerId: entry.schedulerId,
              template: expect.objectContaining({
                data: expect.objectContaining({
                  cron: {
                    pattern: entry.schedule.pattern,
                    schedulerId: entry.schedulerId,
                    tz: entry.schedule.timeZone,
                  },
                  jobId: entry.jobId,
                  payload: entry.payload,
                }),
                opts: expect.objectContaining({
                  ...("opts" in entry ? entry.opts : {}),
                  telemetry: { omitContext: true },
                }),
              }),
            }),
          ),
        ),
      );
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("removes stale schedulers from their current queues", () => {
    const [ownedScheduler] = nightlyCrons;
    const fixture = makeFakeBackgroundJobs({
      initialSchedulers: {
        [ownedScheduler.jobId]: [
          schedulerForEntry(ownedScheduler),
          { key: "deleted-nightly-job", name: "deleted-nightly-job" },
        ],
      },
    });

    return Effect.gen(function* () {
      yield* reconcileCronSchedulers(nightlyCrons);

      expect(fixture.removed).toEqual([
        { jobId: ownedScheduler.jobId, schedulerId: "deleted-nightly-job" },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("preserves an unchanged overdue scheduler so its pending run can catch up", () => {
    const [entry] = nightlyCrons;
    const fixture = makeFakeBackgroundJobs({
      initialSchedulers: {
        [entry.jobId]: [schedulerForEntry(entry, Date.now() - 60_000)],
      },
    });

    return Effect.gen(function* () {
      yield* reconcileCronSchedulers([entry]);

      expect(fixture.upserts).toHaveLength(0);
      expect(fixture.removed).toHaveLength(0);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("upserts an existing scheduler when its configuration changed", () => {
    const [entry] = nightlyCrons;
    const fixture = makeFakeBackgroundJobs({
      initialSchedulers: {
        [entry.jobId]: [{ ...schedulerForEntry(entry), pattern: "0 20 * * *" }],
      },
    });

    return Effect.gen(function* () {
      yield* reconcileCronSchedulers([entry]);

      expect(fixture.upserts).toHaveLength(1);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("upserts schedulers with unexpected static repeat configuration", () => {
    const [entry] = nightlyCrons;
    const unexpectedRepeatOptions: ReadonlyArray<Partial<JobSchedulerJson<unknown>>> = [
      { endDate: Date.now() + 60_000 },
      { every: 60_000 },
      { limit: 1 },
      { offset: 1 },
    ];

    return Effect.forEach(
      unexpectedRepeatOptions,
      (repeatOptions) => {
        const fixture = makeFakeBackgroundJobs({
          initialSchedulers: {
            [entry.jobId]: [{ ...schedulerForEntry(entry), ...repeatOptions }],
          },
        });

        return reconcileCronSchedulers([entry]).pipe(
          Effect.provide(fixture.layer),
          Effect.tap(() => Effect.sync(() => expect(fixture.upserts).toHaveLength(1))),
        );
      },
      { discard: true },
    );
  });

  it.effect("propagates an upsert failure so startup fails", () => {
    const [entry] = nightlyCrons;
    const fixture = makeFakeBackgroundJobs({ failUpsertFor: entry.jobId });

    return Effect.gen(function* () {
      const error = yield* reconcileCronSchedulers([entry]).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CronSchedulerError",
        jobId: entry.jobId,
        operation: "upsert",
      });
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("crons", () => {
  it("selects only local schedules during local development", async () => {
    vi.stubEnv("APP_STAGE", "local-dev");
    vi.resetModules();

    try {
      const localRegistry = await import("#cronsList");

      expect(localRegistry.crons).toEqual(localRegistry.localDevelopmentCrons);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it("contains the notification retention and Meilisearch reindex schedules", () => {
    expect(nightlyCrons.map(({ jobId }) => jobId)).toEqual([
      "delete-expired-notifications",
      "reindex-posts-in-meilisearch",
      "reindex-comments-in-meilisearch",
      "reindex-circles-in-meilisearch",
      "reindex-members-in-meilisearch",
      "reindex-decisions-in-meilisearch",
    ]);
  });

  it("uses declarative nightly schedules and a retry window longer than three minutes", () => {
    expect(nightlyCrons.map(({ schedule }) => schedule.pattern)).toEqual([
      "45 20 * * *",
      "0 21 * * *",
      "15 21 * * *",
      "30 21 * * *",
      "45 21 * * *",
      "0 22 * * *",
    ]);
    expect(nightlyCrons.every(({ opts }) => opts.attempts === 6)).toBe(true);
    expect(nightlyCrons.every(({ opts }) => opts.backoff?.delay === 60_000)).toBe(true);
  });

  it("does not register recurring jobs during local development", () => {
    expect(localDevelopmentCrons).toEqual([]);
  });
});

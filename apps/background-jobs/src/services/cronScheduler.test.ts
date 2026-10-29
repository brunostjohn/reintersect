import type { JobSchedulerJson, JobSchedulerTemplateOptions } from "bullmq";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  type CronJobEntry,
  crons,
  localDevelopmentCrons,
  nightlyCrons,
  scheduledCrons,
} from "#cronsList";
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

  it("uses declarative nightly schedules and a retry window longer than three minutes", () => {
    expect(nightlyCrons.map(({ schedule }) => schedule.pattern)).toEqual([
      "30 20 * * *",
      "35 20 * * *",
      "45 20 * * *",
      "50 20 * * *",
      "55 20 * * *",
      "0 21 * * *",
      "5 21 * * *",
      "15 21 * * *",
      "30 21 * * *",
      "45 21 * * *",
      "50 21 * * *",
      "0 22 * * *",
      "15 22 * * *",
      "20 22 * * *",
      "25 22 * * *",
      "28 22 * * *",
      "30 22 * * *",
      "33 22 * * *",
      "36 22 * * *",
      "40 22 * * *",
      "45 22 * * *",
      "50 22 * * *",
      "55 22 * * *",
      "58 22 * * *",
      "0 23 * * *",
      "10 23 * * *",
      "20 23 * * *",
      "20 23 * * *",
      "25 23 * * *",
      "30 23 * * *",
      "35 23 * * *",
      "40 23 * * 0",
      "50 23 * * *",
      "55 23 * * *",
    ]);
    expect(nightlyCrons.every(({ opts }) => opts.attempts === 6)).toBe(true);
    expect(nightlyCrons.every(({ opts }) => opts.backoff?.delay === 60_000)).toBe(true);
  });

  it("reaps stuck generations every minute in both registries", () => {
    const entries = [...scheduledCrons, ...localDevelopmentCrons].filter(
      ({ jobId }) => jobId === "force-release-stuck-generations",
    );

    expect(entries).toHaveLength(2);
    expect(entries.map(({ schedule }) => schedule.pattern)).toEqual([
      "0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59 * * * *",
      "0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59 * * * *",
    ]);
  });

  it("expires stuck app invocations every minute in both registries", () => {
    const entries = [...scheduledCrons, ...localDevelopmentCrons].filter(
      ({ jobId }) => jobId === "expire-stuck-app-invocations",
    );

    expect(entries).toHaveLength(2);
    expect(
      entries.map(({ schedule, schedulerId }) => ({ pattern: schedule.pattern, schedulerId })),
    ).toEqual(
      Array.from({ length: 2 }, () => ({
        pattern:
          "0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59 * * * *",
        schedulerId: "expire-stuck-app-invocations-frequent",
      })),
    );
  });

  it("schedules file cleanup and the image transform reconcile", () => {
    const schedules = scheduledCrons.map(({ jobId, schedule, schedulerId }) => ({
      jobId,
      pattern: schedule.pattern,
      schedulerId,
    }));

    expect(schedules).toEqual(
      expect.arrayContaining([
        {
          jobId: "deleted-file-cleanup",
          pattern: "20 */6 * * *",
          schedulerId: "deleted-file-cleanup-six-hourly",
        },
        {
          jobId: "pending-file-cleanup",
          pattern: "35 20 * * *",
          schedulerId: "pending-file-cleanup-nightly",
        },
        {
          jobId: "reconcile-image-transforms",
          pattern: "0 23 * * *",
          schedulerId: "reconcile-image-transforms-nightly",
        },
      ]),
    );
  });

  it("keeps the agent recovery sweeps, the stuck app invocation sweep, poll closures, the resource resolver, the video reconcile, the model limit sweep, the chat structuring sweep, the activity sweep, the circle agent routine, watch and note sweeps, the workspace model pool sweep, the proactive outcome scoring and the pending voice memo sweep as local development crons", () => {
    expect(localDevelopmentCrons.map(({ jobId }) => jobId)).toEqual([
      "recover-backfills",
      "process-poll-closures",
      "sweep-stale-queued-messages",
      "sweep-pending-task-continuations",
      "sweep-stale-generations",
      "force-release-stuck-generations",
      "expire-stuck-app-invocations",
      "resolve-connector-resources",
      "reconcile-video-assets",
      "sweep-model-limit-schedules",
      "sweep-chat-structuring",
      "sweep-activity",
      "sweep-circle-agent-routines",
      "sweep-circle-agent-watches",
      "sweep-circle-agent-notes",
      "sweep-workspace-model-pools",
      "score-proactive-outcomes",
      "sweep-pending-voice-memos",
    ]);
  });

  it("reconciles video assets every two minutes in both registries", () => {
    const entries = [...scheduledCrons, ...localDevelopmentCrons].filter(
      ({ jobId }) => jobId === "reconcile-video-assets",
    );

    expect(entries).toHaveLength(2);
    expect(entries.map(({ schedule }) => schedule.pattern)).toEqual([
      "0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48,50,52,54,56,58 * * * *",
      "0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30,32,34,36,38,40,42,44,46,48,50,52,54,56,58 * * * *",
    ]);
  });

  it("recovers durable backfills every minute in both registries", () => {
    const entries = [...scheduledCrons, ...localDevelopmentCrons].filter(
      ({ jobId }) => jobId === "recover-backfills",
    );

    expect(entries).toHaveLength(2);
    expect(
      entries.every(
        ({ schedulerId, payload, schedule }) =>
          schedulerId === "recover-backfills-frequent" &&
          Object.keys(payload).length === 0 &&
          schedule.pattern ===
            `${Array.from({ length: 60 }, (_, minute) => minute).join(",")} * * * *`,
      ),
    ).toBe(true);
  });

  it("scans agent initiations every hour and forces every hour on a manual run", () => {
    const entry: CronJobEntry | undefined = scheduledCrons.find(
      ({ schedulerId }) => schedulerId === "scan-agent-initiations-hourly",
    );

    expect(entry?.schedule.pattern).toBe("0 */1 * * *");
    expect(entry?.payload).toEqual({ forceAllHours: false });
    expect(entry?.manualRunPayload).toEqual({ forceAllHours: true });
  });

  it("resolves connector resources every ten minutes in both registries", () => {
    const entries = [...scheduledCrons, ...localDevelopmentCrons].filter(
      ({ jobId }) => jobId === "resolve-connector-resources",
    );

    expect(entries).toHaveLength(2);
    expect(entries.map(({ schedule }) => schedule.pattern)).toEqual([
      "0,10,20,30,40,50 * * * *",
      "0,10,20,30,40,50 * * * *",
    ]);
    expect(entries.every(({ payload }) => Object.keys(payload).length === 0)).toBe(true);
  });
});

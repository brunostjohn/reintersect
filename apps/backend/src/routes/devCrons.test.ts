import { HttpApiBuilder, HttpServer } from "@effect/platform";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { BackgroundJobs, scheduledCrons } from "@reintersect/background-jobs";
import { Effect, Layer } from "effect";
import { DevCronsApi } from "#devApi";
import { DevCronsApiLive } from "./devCrons";

const SCHEDULER_ID = "consolidate-agent-memory-nightly";
const JOB_ID = "consolidate-agent-memory";
const UNSCHEDULED_ID = "poll-granola-notes-frequent";
const FORCED_SCHEDULER_ID = "scan-agent-initiations-hourly";
const OVERDUE_NEXT = Date.now() - 3_600_000;

const COMPLETED = [{ id: "c1", name: SCHEDULER_ID, finishedOn: 1000 }];
const FAILED = [{ id: "f1", name: SCHEDULER_ID, finishedOn: 2000, failedReason: "boom" }];

interface AddedJob {
  readonly data: Record<string, unknown>;
  readonly name: string;
  readonly opts: Record<string, unknown>;
}

interface SchedulerJson {
  readonly key: string;
  readonly next?: number;
}

interface HandlerOptions {
  readonly addedJobId?: string | null;
  readonly completed?: ReadonlyArray<unknown>;
  readonly failed?: ReadonlyArray<unknown>;
  readonly schedulers?: ReadonlyArray<SchedulerJson>;
}

const disposals: Array<() => Promise<void>> = [];

afterEach(() => Promise.all(disposals.splice(0).map((dispose) => dispose())));

const makeHandler = ({
  addedJobId = "enqueued-1",
  completed = [],
  failed = [],
  schedulers = [],
}: HandlerOptions = {}) => {
  const added: Array<AddedJob> = [];
  const BackgroundJobsTest = Layer.succeed(BackgroundJobs, {
    getQueue: (jobId: string) =>
      Effect.succeed({
        name: jobId,
        add: (name: string, data: Record<string, unknown>, opts: Record<string, unknown>) => {
          added.push({ data, name, opts });

          return Promise.resolve({ id: addedJobId });
        },
        getJobSchedulers: () => Promise.resolve(jobId === JOB_ID ? schedulers : []),
        getJobs: (states: ReadonlyArray<string>) => {
          if (jobId !== JOB_ID) return Promise.resolve([]);

          return Promise.resolve(states.includes("completed") ? completed : failed);
        },
      }),
  } as never);
  const { dispose, handler } = HttpApiBuilder.toWebHandler(
    Layer.mergeAll(
      HttpApiBuilder.api(DevCronsApi).pipe(
        Layer.provide(DevCronsApiLive.pipe(Layer.provide(BackgroundJobsTest))),
      ),
      HttpServer.layerContext,
    ),
  );

  disposals.push(dispose);

  return { added, handler };
};

describe("DevCronsApiLive", () => {
  it("lists every registered cron with BullMQ's persisted next run and its last run", async () => {
    const { handler } = makeHandler({
      completed: COMPLETED,
      failed: FAILED,
      schedulers: [{ key: SCHEDULER_ID, next: OVERDUE_NEXT }],
    });

    const response = await handler(new Request("http://dev.test/dev/crons"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.map((cron: { schedulerId: string }) => cron.schedulerId)).toEqual(
      scheduledCrons.map((cron) => cron.schedulerId),
    );

    const entry = scheduledCrons.find((cron) => cron.schedulerId === SCHEDULER_ID);
    const row = body.find((cron: { schedulerId: string }) => cron.schedulerId === SCHEDULER_ID);

    expect(row).toMatchObject({
      jobId: JOB_ID,
      pattern: entry?.schedule.pattern,
      timeZone: entry?.schedule.timeZone,
      nextRunAt: OVERDUE_NEXT,
      hasScheduler: true,
      lastRun: { id: "f1", state: "failed", finishedOn: 2000, failedReason: "boom" },
    });
    expect(row.nextRunAt).toBeLessThan(Date.now());
  });

  it("computes the next run from the pattern when BullMQ holds no scheduler", async () => {
    const { handler } = makeHandler();

    const response = await handler(new Request("http://dev.test/dev/crons"));
    const body = await response.json();

    const row = body.find((cron: { schedulerId: string }) => cron.schedulerId === UNSCHEDULED_ID);

    expect(row).toMatchObject({ hasScheduler: false });
    expect(row.lastRun).toBeUndefined();
    expect(row.nextRunAt).toBeGreaterThan(Date.now());
  });

  it("computes the next run from the pattern when the scheduler has no persisted next", async () => {
    const { handler } = makeHandler({ schedulers: [{ key: SCHEDULER_ID }] });

    const response = await handler(new Request("http://dev.test/dev/crons"));
    const body = await response.json();

    const row = body.find((cron: { schedulerId: string }) => cron.schedulerId === SCHEDULER_ID);

    expect(row).toMatchObject({ hasScheduler: true });
    expect(row.nextRunAt).toBeGreaterThan(Date.now());
  });

  it("enqueues a run with the scheduler template and without cron check-in metadata", async () => {
    const { added, handler } = makeHandler();

    const response = await handler(
      new Request(`http://dev.test/dev/crons/${SCHEDULER_ID}/run`, { method: "POST" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "enqueued-1" });
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      name: SCHEDULER_ID,
      data: { id: SCHEDULER_ID, jobId: JOB_ID, payload: {}, timestamp: 0 },
      opts: { telemetry: { omitContext: true } },
    });
    expect(added[0]?.data).not.toHaveProperty("cron");
  });

  it("enqueues a manual run with the payload that overrides the scheduled one", async () => {
    const { added, handler } = makeHandler();

    const response = await handler(
      new Request(`http://dev.test/dev/crons/${FORCED_SCHEDULER_ID}/run`, { method: "POST" }),
    );

    expect(response.status).toBe(200);
    expect(added[0]).toMatchObject({
      name: FORCED_SCHEDULER_ID,
      data: { jobId: "scan-agent-initiations", payload: { forceAllHours: true } },
    });
  });

  it("fails the run when BullMQ returns a job without an id", async () => {
    const { handler } = makeHandler({ addedJobId: null });

    const response = await handler(
      new Request(`http://dev.test/dev/crons/${SCHEDULER_ID}/run`, { method: "POST" }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ _tag: "DevCronOperationError" });
  });

  it("rejects an unknown scheduler id", async () => {
    const { added, handler } = makeHandler();

    const response = await handler(
      new Request("http://dev.test/dev/crons/not-a-cron/run", { method: "POST" }),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      _tag: "DevCronNotFoundError",
      schedulerId: "not-a-cron",
    });
    expect(added).toHaveLength(0);
  });
});

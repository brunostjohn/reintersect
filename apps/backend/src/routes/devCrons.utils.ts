import type { Job } from "bullmq";
import { Array, Option, Order, pipe } from "effect";

const byFinishedOn = Order.mapInput(Order.number, (run: { finishedOn: number }) => run.finishedOn);

interface CronRunsOptions {
  jobs: ReadonlyArray<Job | undefined>;
  schedulerId: string;
  state: "completed" | "failed";
}

const cronRuns = ({ jobs, schedulerId, state }: CronRunsOptions) =>
  Array.filterMap(jobs, (job) =>
    pipe(
      Option.filter(Option.fromNullable(job), ({ name }) => name === schedulerId),
      Option.flatMap((run) =>
        Option.map(Option.fromNullable(run.finishedOn), (finishedOn) => ({
          id: run.id ?? "",
          state,
          finishedOn,
          failedReason: pipe(
            Option.fromNullable(run.failedReason),
            Option.filter((reason) => reason.length > 0),
          ),
        })),
      ),
    ),
  );

interface LastCronRunOptions {
  completed: ReadonlyArray<Job | undefined>;
  failed: ReadonlyArray<Job | undefined>;
  schedulerId: string;
}

export const lastCronRun = ({ completed, failed, schedulerId }: LastCronRunOptions) =>
  pipe(
    [
      ...cronRuns({ jobs: completed, schedulerId, state: "completed" }),
      ...cronRuns({ jobs: failed, schedulerId, state: "failed" }),
    ],
    Array.sort(byFinishedOn),
    Array.last,
  );

import type { Job } from "bullmq";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { lastCronRun } from "./devCrons.utils";

const SCHEDULER_ID = "consolidate-agent-memory-nightly";

interface FakeJobOptions {
  readonly failedReason?: string;
  readonly finishedOn?: number;
  readonly id: string;
  readonly name: string;
}

const fakeJob = ({ failedReason, finishedOn, id, name }: FakeJobOptions) =>
  ({ failedReason, finishedOn, id, name }) as Job;

describe("lastCronRun", () => {
  it("returns the most recently finished run across completed and failed", () => {
    const run = lastCronRun({
      completed: [fakeJob({ id: "c1", name: SCHEDULER_ID, finishedOn: 1000 })],
      failed: [fakeJob({ id: "f1", name: SCHEDULER_ID, finishedOn: 2000, failedReason: "boom" })],
      schedulerId: SCHEDULER_ID,
    });

    expect(run).toEqual(
      Option.some({
        id: "f1",
        state: "failed",
        finishedOn: 2000,
        failedReason: Option.some("boom"),
      }),
    );
  });

  it("ignores jobs belonging to another scheduler", () => {
    const run = lastCronRun({
      completed: [
        fakeJob({ id: "other", name: "some-other-scheduler", finishedOn: 9000 }),
        fakeJob({ id: "c1", name: SCHEDULER_ID, finishedOn: 1000 }),
      ],
      failed: [],
      schedulerId: SCHEDULER_ID,
    });

    expect(run).toEqual(
      Option.some({
        id: "c1",
        state: "completed",
        finishedOn: 1000,
        failedReason: Option.none(),
      }),
    );
  });

  it("skips unfinished jobs and empty failure reasons", () => {
    const run = lastCronRun({
      completed: [fakeJob({ id: "c1", name: SCHEDULER_ID })],
      failed: [fakeJob({ id: "f1", name: SCHEDULER_ID, finishedOn: 500, failedReason: "" })],
      schedulerId: SCHEDULER_ID,
    });

    expect(run).toEqual(
      Option.some({
        id: "f1",
        state: "failed",
        finishedOn: 500,
        failedReason: Option.none(),
      }),
    );
  });

  it("returns none when the scheduler has never run", () => {
    const run = lastCronRun({ completed: [], failed: [], schedulerId: SCHEDULER_ID });

    expect(run).toEqual(Option.none());
  });
});

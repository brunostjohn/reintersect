import { describe, expect, it } from "@effect/vitest";
import { Array, Cron, Option } from "effect";
import { scheduledCrons } from "#cronsList";
import { jobs } from "#jobsList";

describe("scheduledCrons", () => {
  it("only schedules registered jobs under unique scheduler ids", () => {
    const jobIds = Array.map(jobs, ({ id }) => id);
    const schedulerIds = Array.map(scheduledCrons, ({ schedulerId }) => schedulerId);

    for (const { jobId } of scheduledCrons) {
      expect(jobIds).toContain(jobId);
    }
    expect(Array.dedupe(schedulerIds)).toEqual(schedulerIds);
  });

  it("sweeps Slack imports five minutes past every hour", () => {
    const sweep = Array.findFirst(scheduledCrons, ({ jobId }) => jobId === "slack-import-sweep");

    expect(Option.map(sweep, ({ schedulerId }) => schedulerId)).toEqual(
      Option.some("slack-import-sweep-hourly"),
    );
    expect(Option.map(sweep, ({ schedule }) => schedule.pattern)).toEqual(
      Option.some("5 */1 * * *"),
    );

    const next = Option.map(sweep, ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-09-24T10:30:00Z")),
    );

    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-09-24T11:05:00.000Z"),
    );
  });
});

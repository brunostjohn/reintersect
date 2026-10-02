import { describe, expect, it } from "@effect/vitest";
import { Array, Cron, Option } from "effect";
import { type CronJobEntry, localDevelopmentCrons, scheduledCrons } from "#cronsList";
import { jobs } from "#jobsList";

const EVERY_MINUTE = `${Array.join(Array.makeBy(60, String), ",")} * * * *`;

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

  it("sweeps model limit schedules every minute in both registries and forces every schedule on a manual run", () => {
    const registries: ReadonlyArray<CronJobEntry> = [...scheduledCrons, ...localDevelopmentCrons];
    const entries = Array.filter(
      registries,
      ({ jobId }) => jobId === "sweep-model-limit-schedules",
    );

    expect(
      Array.map(entries, ({ manualRunPayload, payload, schedule, schedulerId }) => ({
        manualRunPayload,
        payload,
        pattern: schedule.pattern,
        schedulerId,
      })),
    ).toStrictEqual(
      Array.replicate(
        {
          manualRunPayload: { forceDue: true },
          payload: { forceDue: false },
          pattern: EVERY_MINUTE,
          schedulerId: "sweep-model-limit-schedules",
        },
        2,
      ),
    );
  });
});

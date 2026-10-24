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

  it("sweeps chat imports five minutes past every hour", () => {
    const sweep = Array.findFirst(scheduledCrons, ({ jobId }) => jobId === "chat-import-sweep");

    expect(Option.map(sweep, ({ schedulerId }) => schedulerId)).toEqual(
      Option.some("chat-import-sweep-hourly"),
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

  it("sweeps circle agent routines, watches and notes in both registries", () => {
    const registries: ReadonlyArray<CronJobEntry> = [...scheduledCrons, ...localDevelopmentCrons];
    const schedulesOf = (jobId: string) =>
      Array.map(
        Array.filter(registries, (entry) => entry.jobId === jobId),
        ({ schedule, schedulerId }) => ({ pattern: schedule.pattern, schedulerId }),
      );

    expect(schedulesOf("sweep-circle-agent-routines")).toStrictEqual(
      Array.replicate(
        { pattern: EVERY_MINUTE, schedulerId: "sweep-circle-agent-routines-minutely" },
        2,
      ),
    );
    expect(schedulesOf("sweep-circle-agent-watches")).toStrictEqual(
      Array.replicate(
        {
          pattern: "0,5,10,15,20,25,30,35,40,45,50,55 * * * *",
          schedulerId: "sweep-circle-agent-watches-frequent",
        },
        2,
      ),
    );
    expect(schedulesOf("sweep-circle-agent-notes")).toStrictEqual(
      Array.replicate(
        { pattern: "0,10,20,30,40,50 * * * *", schedulerId: "sweep-circle-agent-notes-frequent" },
        2,
      ),
    );
  });
});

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

  it("sweeps story units every five minutes on deployed workers but never on its own locally", () => {
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "sweep-story-units",
    );

    expect(
      Array.map(
        Array.filter(scheduledCrons, ({ jobId }) => jobId === "sweep-story-units"),
        ({ payload, schedule, schedulerId }) => ({
          payload,
          pattern: schedule.pattern,
          schedulerId,
        }),
      ),
    ).toStrictEqual([
      {
        payload: {},
        pattern: "0,5,10,15,20,25,30,35,40,45,50,55 * * * *",
        schedulerId: "sweep-story-units-frequent",
      },
    ]);
    expect(local).toStrictEqual([]);
  });

  it("checks story citations for deleted sources every fifteen minutes, outside local development", () => {
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "sweep-story-citations",
    );

    expect(
      Array.map(
        Array.filter(scheduledCrons, ({ jobId }) => jobId === "sweep-story-citations"),
        ({ payload, schedule, schedulerId }) => ({
          payload,
          pattern: schedule.pattern,
          schedulerId,
        }),
      ),
    ).toStrictEqual([
      {
        payload: {},
        pattern: "0,15,30,45 * * * *",
        schedulerId: "sweep-story-citations-frequent",
      },
    ]);
    expect(local).toStrictEqual([]);
  });

  it("detects story themes nightly at 23:25 Los Angeles time, outside local development", () => {
    const nightly = Array.filter(scheduledCrons, ({ jobId }) => jobId === "detect-story-themes");
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "detect-story-themes",
    );
    const next = Option.map(Array.head(nightly), ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-10-24T12:00:00Z")),
    );

    expect(
      Array.map(nightly, ({ payload, schedule, schedulerId }) => ({
        payload,
        pattern: schedule.pattern,
        timeZone: schedule.timeZone,
        schedulerId,
      })),
    ).toStrictEqual([
      {
        payload: { trigger: "nightly" },
        pattern: "25 23 * * *",
        timeZone: "America/Los_Angeles",
        schedulerId: "detect-story-themes-nightly",
      },
    ]);
    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-25T06:25:00.000Z"),
    );
    expect(local).toStrictEqual([]);
  });

  it("checks story source gates nightly at 23:35 Los Angeles time, outside local development", () => {
    const nightly = Array.filter(
      scheduledCrons,
      ({ jobId }) => jobId === "check-story-source-gates",
    );
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "check-story-source-gates",
    );
    const next = Option.map(Array.head(nightly), ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-10-24T12:00:00Z")),
    );

    expect(
      Array.map(nightly, ({ payload, schedule, schedulerId }) => ({
        payload,
        pattern: schedule.pattern,
        timeZone: schedule.timeZone,
        schedulerId,
      })),
    ).toStrictEqual([
      {
        payload: {},
        pattern: "35 23 * * *",
        timeZone: "America/Los_Angeles",
        schedulerId: "check-story-source-gates-nightly",
      },
    ]);
    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-25T06:35:00.000Z"),
    );
    expect(local).toStrictEqual([]);
  });

  it("writes the story briefs nightly at 21:05 Los Angeles time, outside local development", () => {
    const nightly = Array.filter(scheduledCrons, ({ jobId }) => jobId === "write-story-brief");
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "write-story-brief",
    );
    const next = Option.map(Array.head(nightly), ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-10-24T12:00:00Z")),
    );

    expect(
      Array.map(nightly, ({ payload, schedule, schedulerId }) => ({
        payload,
        pattern: schedule.pattern,
        timeZone: schedule.timeZone,
        schedulerId,
      })),
    ).toStrictEqual([
      {
        payload: { trigger: "nightly" },
        pattern: "5 21 * * *",
        timeZone: "America/Los_Angeles",
        schedulerId: "write-story-brief-nightly",
      },
    ]);
    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-25T04:05:00.000Z"),
    );
    expect(local).toStrictEqual([]);
  });

  it("distills stories nightly at 23:55 Los Angeles time, outside local development", () => {
    const nightly = Array.filter(scheduledCrons, ({ jobId }) => jobId === "distill-stories");
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "distill-stories",
    );
    const next = Option.map(Array.head(nightly), ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-10-24T12:00:00Z")),
    );

    expect(
      Array.map(nightly, ({ payload, schedule, schedulerId }) => ({
        payload,
        pattern: schedule.pattern,
        timeZone: schedule.timeZone,
        schedulerId,
      })),
    ).toStrictEqual([
      {
        payload: {},
        pattern: "55 23 * * *",
        timeZone: "America/Los_Angeles",
        schedulerId: "distill-stories-nightly",
      },
    ]);
    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-25T06:55:00.000Z"),
    );
    expect(local).toStrictEqual([]);
  });

  it("reindexes stories in search nightly at 21:50 Los Angeles time, outside local development", () => {
    const nightly = Array.filter(
      scheduledCrons,
      ({ jobId }) => jobId === "reindex-stories-in-meilisearch",
    );
    const local = Array.filter(
      localDevelopmentCrons,
      ({ jobId }: CronJobEntry) => jobId === "reindex-stories-in-meilisearch",
    );
    const next = Option.map(Array.head(nightly), ({ schedule }) =>
      Cron.next(schedule.cron, new Date("2026-10-24T12:00:00Z")),
    );

    expect(
      Array.map(nightly, ({ payload, schedule, schedulerId }) => ({
        payload,
        pattern: schedule.pattern,
        timeZone: schedule.timeZone,
        schedulerId,
      })),
    ).toStrictEqual([
      {
        payload: {},
        pattern: "50 21 * * *",
        timeZone: "America/Los_Angeles",
        schedulerId: "reindex-stories-in-meilisearch-nightly",
      },
    ]);
    expect(Option.map(next, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-25T04:50:00.000Z"),
    );
    expect(local).toStrictEqual([]);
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

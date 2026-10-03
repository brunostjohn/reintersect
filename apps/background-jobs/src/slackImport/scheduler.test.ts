import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, TestClock } from "effect";
import { SlackImportSchedulerLive } from "#slackImport/scheduler";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const IMPORT_ID = "import-1";

const JOB_RETRY = { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } };

const testLayer = Layer.provideMerge(SlackImportSchedulerLive, BackgroundJobsTestLayer);

describe("SlackImportSchedulerLive", () => {
  it.effect("keys every import job by its logical step", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.proposal({ importId: IMPORT_ID, request: 2 });
      yield* scheduling.extras(IMPORT_ID);
      yield* scheduling.messages("part-1");
      yield* scheduling.files({ importId: IMPORT_ID, seq: 7, delayMs: 9000 });
      yield* scheduling.finalize({ importId: IMPORT_ID, reason: "completed" });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs).toEqual([
        {
          jobId: "slack-import-propose-circles",
          payload: { importId: IMPORT_ID, request: 2 },
          idempotencyKey: `${IMPORT_ID}-2`,
          options: JOB_RETRY,
        },
        {
          jobId: "slack-import-extras",
          payload: { importId: IMPORT_ID },
          idempotencyKey: IMPORT_ID,
          options: JOB_RETRY,
        },
        {
          jobId: "slack-import-messages",
          payload: { partId: "part-1" },
          idempotencyKey: "part-1",
          options: JOB_RETRY,
        },
        {
          jobId: "slack-import-files",
          payload: { importId: IMPORT_ID, seq: 7 },
          idempotencyKey: `${IMPORT_ID}-7`,
          options: { delay: 9000, ...JOB_RETRY },
        },
        {
          jobId: "slack-import-finalize",
          payload: { importId: IMPORT_ID, reason: "completed" },
          idempotencyKey: `${IMPORT_ID}-completed`,
          options: JOB_RETRY,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys delayed messages waits by minute to dodge completed job ids", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* TestClock.adjust("5 minutes");
      yield* scheduling.messages("part-1", { delayMs: 60_000 });
      yield* scheduling.messages("part-1", { delayMs: 60_000 });
      yield* TestClock.adjust("1 minute");
      yield* scheduling.messages("part-1", { delayMs: 60_000 });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        "part-1-wait-5",
        "part-1-wait-5",
        "part-1-wait-6",
      ]);
      expect(jobs[0]).toEqual({
        jobId: "slack-import-messages",
        payload: { partId: "part-1" },
        idempotencyKey: "part-1-wait-5",
        options: {
          attempts: 3,
          backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
          delay: 60_000,
        },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys a restarted messages job apart from its first run and its waits", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* TestClock.adjust("5 minutes");
      yield* scheduling.messages("part-1");
      yield* scheduling.messages("part-1", { delayMs: 60_000 });
      yield* scheduling.messages("part-1", { restartKey: "circles-42" });
      yield* scheduling.messages("part-1", { restartKey: "sweep-7" });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        "part-1",
        "part-1-wait-5",
        "part-1-circles-42",
        "part-1-sweep-7",
      ]);
      expect(jobs[2]?.payload).toEqual({ partId: "part-1" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("puts the promotion cursor in the key so each slice is a new job", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.promote({ importId: IMPORT_ID, teamId: "team-1" });
      yield* scheduling.promote({
        importId: IMPORT_ID,
        teamId: "team-1",
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
      });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        `${IMPORT_ID}-team-1`,
        `${IMPORT_ID}-team-1-2026-09-01T10:00:00.000Z-message-9`,
      ]);
      expect(jobs[0]?.options).toEqual({
        attempts: 3,
        backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
      });
      expect(jobs[1]?.payload).toEqual({
        importId: IMPORT_ID,
        teamId: "team-1",
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys each channel fold by import and channel with bounded retries", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.fold({ importId: IMPORT_ID, channelId: "C_INC" });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs).toEqual([
        {
          jobId: "slack-import-fold",
          payload: { importId: IMPORT_ID, channelId: "C_INC" },
          idempotencyKey: `${IMPORT_ID}-fold-C_INC`,
          options: { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys each archive indexing slice by its cursor", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.indexArchive({ importId: IMPORT_ID });
      yield* scheduling.indexArchive({
        importId: IMPORT_ID,
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
      });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ jobId }) => jobId)).toEqual([
        "index-slack-archive",
        "index-slack-archive",
      ]);
      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        IMPORT_ID,
        `${IMPORT_ID}-2026-09-01T10:00:00.000Z-message-9`,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys a restarted archive indexing chain apart from the original chain", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.indexArchive({ importId: IMPORT_ID, restartKey: "sweep-7" });
      yield* scheduling.indexArchive({
        importId: IMPORT_ID,
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
        restartKey: "sweep-7",
      });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        `${IMPORT_ID}-sweep-7`,
        `${IMPORT_ID}-sweep-7-2026-09-01T10:00:00.000Z-message-9`,
      ]);
      expect(jobs[1]?.payload).toEqual({
        importId: IMPORT_ID,
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
        restartKey: "sweep-7",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys a restarted promotion chain apart from the original chain", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.promote({ importId: IMPORT_ID, teamId: "team-1", restartKey: "restart-9" });
      yield* scheduling.promote({
        importId: IMPORT_ID,
        teamId: "team-1",
        restartKey: "restart-9",
        afterCreatedAt: "2026-09-01T10:00:00.000Z",
        afterId: "message-9",
      });
      const jobs = yield* recorder.getScheduledJobs;

      expect(jobs.map(({ idempotencyKey }) => idempotencyKey)).toEqual([
        `${IMPORT_ID}-team-1-restart-9`,
        `${IMPORT_ID}-team-1-restart-9-2026-09-01T10:00:00.000Z-message-9`,
      ]);
      expect(jobs[0]?.payload).toEqual({
        importId: IMPORT_ID,
        teamId: "team-1",
        restartKey: "restart-9",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules the promotion follow-ups with their own keys and retries", () =>
    Effect.gen(function* () {
      const scheduling = yield* SlackImportScheduling;
      const recorder = yield* BackgroundJobsTest;

      yield* scheduling.indexConversations(["post-b", "post-a"]);
      yield* scheduling.indexConversations(["post-a", "post-b"]);
      yield* scheduling.summarizePost({ postId: "post-a", userId: "user-1" });
      yield* scheduling.recomputeTopCommenters("post-a");
      const [first, second, summary, topCommenters] = yield* recorder.getScheduledJobs;

      expect(first?.idempotencyKey).toMatch(/^[0-9a-f]{32}$/);
      expect(second?.idempotencyKey).toBe(first?.idempotencyKey);
      expect(summary).toEqual({
        jobId: "summarize-imported-post",
        payload: { postId: "post-a", userId: "user-1" },
        idempotencyKey: "post-a",
        options: { attempts: 3, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
      });
      expect(topCommenters).toMatchObject({
        jobId: "recompute-top-commenters",
        payload: { postId: "post-a" },
        options: { delay: 60_000, deduplication: { id: "top-commenters:post-a" } },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

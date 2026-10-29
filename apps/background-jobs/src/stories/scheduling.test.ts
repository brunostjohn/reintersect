import type { StoryHumanEditSession } from "@reintersect/story-doc";
import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, Option, TestClock } from "effect";
import { SYNC_STORY_TO_MEILISEARCH_JOB } from "#jobDefinitions/meilisearch/syncStoryToMeilisearch";
import { RECORD_STORY_EDIT_JOB } from "#stories/edits/contract";
import {
  ASSIGN_STORY_UNITS_JOB,
  AssignStoryUnitsPayload,
  DETECT_STORY_THEMES_JOB,
  DetectStoryThemesPayload,
  MERGE_STORIES_JOB,
  PURGE_STORY_EVIDENCE_JOB,
  PurgeStoryEvidencePayload,
  RUN_STORY_AGENT_REQUEST_JOB,
  STORY_AGENT_RUN_JOB_OPTIONS,
  STORY_MERGE_JOB_OPTIONS,
  WRITE_STORY_JOB,
  WriteStoryPayload,
} from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { BackgroundJobsTest } from "#testFixtures/backgroundJobs";
import { StoryScheduling } from "./scheduling.ts";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const START = Date.parse("2026-10-24T09:00:00.000Z");

const at = (minutes: number) => TestClock.setTime(START + minutes * MINUTE);

const dirty = (urgency: "urgent" | "normal", storyId = "story-1") =>
  Effect.flatMap(StoryScheduling, (scheduling) => scheduling.markStoryDirty({ storyId, urgency }));

const writeJobs = scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

const minutesUntil = (deadlineAt: number) => (deadlineAt - START) / MINUTE;

const scheduledRequests = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
    Effect.map(getScheduledJobs, (jobs) =>
      Array.filterMap(jobs, (job) =>
        Option.liftPredicate(
          { payload: job.payload, idempotencyKey: job.idempotencyKey, options: job.options },
          () => job.jobId === jobId,
        ),
      ),
    ),
  );

describe("StoryScheduling.markStoryDirty", () => {
  it.effect("waits 20 quiet minutes for normal activity and 2 for urgent activity", () =>
    Effect.gen(function* () {
      yield* at(0);
      yield* dirty("normal", "story-normal");
      yield* dirty("urgent", "story-urgent");

      const jobs = yield* writeJobs;

      expect(jobs).toStrictEqual([
        {
          payload: {
            storyId: "story-normal",
            reason: "window",
            urgency: "normal",
            deadlineAt: START + 20 * MINUTE,
          },
          idempotencyKey: `story-write:story-normal-${START + 20 * MINUTE}`,
          delay: 20 * MINUTE,
        },
        {
          payload: {
            storyId: "story-urgent",
            reason: "window",
            urgency: "urgent",
            deadlineAt: START + 2 * MINUTE,
          },
          idempotencyKey: `story-write:story-urgent-${START + 2 * MINUTE}`,
          delay: 2 * MINUTE,
        },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("keeps an urgent window urgent when normal activity follows", () =>
    Effect.gen(function* () {
      yield* at(0);
      yield* dirty("urgent");
      yield* at(1);
      yield* dirty("normal");

      const jobs = yield* writeJobs;

      expect(Array.map(jobs, ({ payload }) => payload.urgency)).toStrictEqual(["urgent", "urgent"]);
      expect(Array.map(jobs, ({ payload }) => minutesUntil(payload.deadlineAt))).toStrictEqual([
        2, 3,
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("caps a normal window at its twelfth signal", () =>
    Effect.gen(function* () {
      yield* Effect.forEach(
        Array.range(0, 11),
        (minute) => Effect.zipRight(at(minute), dirty("normal")),
        { discard: true },
      );

      const jobs = yield* writeJobs;

      expect(Array.map(jobs, ({ payload }) => minutesUntil(payload.deadlineAt))).toStrictEqual([
        20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 11,
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestStoryWrite", () => {
  it.effect("dedupes manual writes within a minute and bypasses the window", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* at(0);
      yield* scheduling.requestStoryWrite({ storyId: "story-1", reason: "manual" });
      yield* TestClock.adjust(Duration.seconds(30));
      yield* scheduling.requestStoryWrite({ storyId: "story-1", reason: "manual" });
      yield* at(1);
      yield* scheduling.requestStoryWrite({ storyId: "story-1", reason: "manual" });

      const jobs = yield* writeJobs;

      expect(jobs[0]?.payload).toStrictEqual({
        storyId: "story-1",
        reason: "manual",
        urgency: "urgent",
        deadlineAt: START,
      });
      expect(jobs[0]?.delay).toBeUndefined();
      expect(jobs[0]?.idempotencyKey).toBe(jobs[1]?.idempotencyKey);
      expect(jobs[2]?.idempotencyKey).not.toBe(jobs[1]?.idempotencyKey);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestDetection", () => {
  it.effect("dedupes pool detection per room in 30-minute buckets", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      const request = (roomKey: string, trigger: "pool" | "nightly") =>
        scheduling.requestDetection({ organizationId: "org-1", roomKey, trigger });

      yield* at(0);
      yield* request("workspace", "pool");
      yield* at(10);
      yield* request("workspace", "pool");
      yield* request("circle:team-1", "pool");
      yield* request("workspace", "nightly");
      yield* at(31);
      yield* request("workspace", "pool");

      const keys = Array.map(
        yield* scheduledStoryJobs(DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload),
        ({ idempotencyKey }) => idempotencyKey,
      );

      expect(keys[0]).toBe(keys[1]);
      expect(Array.dedupe(keys)).toHaveLength(4);
      expect(keys[0]).toMatch(/^org-1-workspace-pool-/);
      expect(keys[2]).toMatch(/^org-1-circle:team-1-pool-/);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestEvidencePurge", () => {
  it.effect("sorts and dedupes refs so a retry with the same deletions reuses the job id", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* scheduling.requestEvidencePurge({
        organizationId: "org-1",
        refs: [
          { kind: "dmMessage", id: "dm-2" },
          { kind: "conversation", id: "post-1" },
          { kind: "dmMessage", id: "dm-2" },
        ],
      });
      yield* scheduling.requestEvidencePurge({
        organizationId: "org-1",
        refs: [
          { kind: "conversation", id: "post-1" },
          { kind: "dmMessage", id: "dm-2" },
        ],
      });
      yield* scheduling.requestEvidencePurge({ organizationId: "org-1", refs: [] });

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload }) => payload)).toStrictEqual(
        Array.replicate(
          {
            organizationId: "org-1",
            refs: [
              { kind: "conversation", id: "post-1" },
              { kind: "dmMessage", id: "dm-2" },
            ],
          },
          2,
        ),
      );
      expect(jobs[0]?.idempotencyKey).toBe(jobs[1]?.idempotencyKey);
      expect(jobs[0]?.idempotencyKey).toMatch(/^org-1-[0-9a-f]{64}$/);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("splits large purges into chunks of two hundred refs", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* scheduling.requestEvidencePurge({
        organizationId: "org-1",
        refs: Array.makeBy(250, (index) => ({
          kind: "chatMessage" as const,
          id: `message-${String(index).padStart(3, "0")}`,
        })),
      });

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload }) => payload.refs.length)).toStrictEqual([200, 50]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("gives a restart a fresh job id and carries its key to the purge", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      const refs = [{ kind: "call" as const, id: "call-1" }];

      yield* scheduling.requestEvidencePurge({ organizationId: "org-1", refs });
      yield* scheduling.requestEvidencePurge({ organizationId: "org-1", refs, restartKey: "r7" });

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload }) => payload)).toStrictEqual([
        { organizationId: "org-1", refs },
        { organizationId: "org-1", refs, restartKey: "r7" },
      ]);
      expect(jobs[1]?.idempotencyKey).toBe(`${jobs[0]?.idempotencyKey}-r7`);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );

  it.effect("delays a requeued purge and keys it apart from the exhausted one", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      const refs = [{ kind: "call" as const, id: "call-1" }];

      yield* scheduling.requestEvidencePurge({ organizationId: "org-1", refs, restartKey: "r7" });
      yield* scheduling.requestEvidencePurge({
        organizationId: "org-1",
        refs,
        restartKey: "r7",
        requeue: { attempt: 2, delay: Duration.hours(2) },
      });

      const jobs = yield* scheduledStoryJobs(PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload);

      expect(Array.map(jobs, ({ payload, delay }) => [payload, delay])).toStrictEqual([
        [{ organizationId: "org-1", refs, restartKey: "r7" }, undefined],
        [
          { organizationId: "org-1", refs, restartKey: "r7", requeue: 2 },
          Duration.toMillis(Duration.hours(2)),
        ],
      ]);
      expect(jobs[1]?.idempotencyKey).toBe(`${jobs[0]?.idempotencyKey}-requeue-2`);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.assignUnits", () => {
  it.effect("groups unit keys by room in chunks of fifty", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* scheduling.assignUnits({
        organizationId: "org-1",
        units: [
          ...Array.makeBy(60, (index) => ({ unitKey: `conv:a-${index}`, roomKey: "workspace" })),
          { unitKey: "dm:m1:m2:x", roomKey: "pair:m1:m2" },
          { unitKey: "dm:m1:m2:x", roomKey: "pair:m1:m2" },
        ],
      });

      const jobs = yield* scheduledStoryJobs(ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload);

      expect(
        Array.map(jobs, ({ payload }) => ({
          roomKey: payload.roomKey,
          units: payload.unitKeys.length,
        })),
      ).toStrictEqual([
        { roomKey: "workspace", units: 50 },
        { roomKey: "workspace", units: 10 },
        { roomKey: "pair:m1:m2", units: 1 },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestAgentRun", () => {
  it.effect("keys an interactive run by its id and action so a double submit stays one job", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* scheduling.requestAgentRun({ runId: "run-1", action: "run" });
      yield* scheduling.requestAgentRun({ runId: "run-1", action: "run" });
      yield* scheduling.requestAgentRun({ runId: "run-1", action: "undo" });

      const requests = yield* scheduledRequests(RUN_STORY_AGENT_REQUEST_JOB);

      expect(requests).toStrictEqual([
        {
          payload: { runId: "run-1", action: "run" },
          idempotencyKey: "run-1-run",
          options: { attempts: 2, backoff: { type: "exponential", delay: 2000, jitter: 0.2 } },
        },
        {
          payload: { runId: "run-1", action: "run" },
          idempotencyKey: "run-1-run",
          options: STORY_AGENT_RUN_JOB_OPTIONS,
        },
        {
          payload: { runId: "run-1", action: "undo" },
          idempotencyKey: "run-1-undo",
          options: STORY_AGENT_RUN_JOB_OPTIONS,
        },
      ]);
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestMerge", () => {
  it.effect("gives every merge request its own job so a merge after a revert still runs", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      const merge = {
        organizationId: "org-1",
        storyId: "story-a",
        intoStoryId: "story-b",
        requestedByMemberId: "member-1",
      };

      yield* at(0);
      yield* scheduling.requestMerge(merge);
      yield* scheduling.requestMerge(merge);

      const requests = yield* scheduledRequests(MERGE_STORIES_JOB);
      const keys = Array.map(requests, ({ idempotencyKey }) => idempotencyKey ?? "");

      expect(Array.dedupe(keys)).toHaveLength(2);
      expect(Array.every(keys, (key) => key.startsWith("story-a-story-b-"))).toBe(true);
      expect(Array.map(requests, ({ payload, options }) => ({ payload, options }))).toStrictEqual(
        Array.replicate({ payload: merge, options: STORY_MERGE_JOB_OPTIONS }, 2),
      );
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestStorySearchSync", () => {
  it.effect("debounces a story's search sync by 30 seconds under one deduplication id", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      yield* scheduling.requestStorySearchSync("story-1");
      yield* scheduling.requestStorySearchSync("story-1");

      const requests = yield* scheduledRequests(SYNC_STORY_TO_MEILISEARCH_JOB);

      expect(requests).toHaveLength(2);
      expect(requests[0]).toStrictEqual({
        payload: { storyId: "story-1" },
        idempotencyKey: undefined,
        options: {
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          delay: 30_000,
          deduplication: { id: "story:story-1", ttl: 29_900, extend: true, replace: true },
        },
      });
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

describe("StoryScheduling.requestEditRecord", () => {
  it.effect("keys an edit session by its block and end so a resent session stays one job", () =>
    Effect.gen(function* () {
      const scheduling = yield* StoryScheduling;

      const session: StoryHumanEditSession = {
        storyId: "story-1",
        blockId: "b1",
        memberIds: ["member-1"],
        attribution: "exact",
        sigHash: "sig-1",
        gate: null,
        region: "body",
        startedAt: START,
        endedAt: START + 10_000,
        before: null,
        after: { type: "paragraph", attrs: { blockId: "b1" } },
        createdFromScratch: true,
      };

      yield* scheduling.requestEditRecord(session);
      yield* scheduling.requestEditRecord(session);
      yield* scheduling.requestEditRecord({ ...session, endedAt: START + 20_000 });

      const requests = yield* scheduledRequests(RECORD_STORY_EDIT_JOB);

      expect(Array.map(requests, ({ idempotencyKey }) => idempotencyKey)).toStrictEqual([
        `story-1-b1-${START + 10_000}`,
        `story-1-b1-${START + 10_000}`,
        `story-1-b1-${START + 20_000}`,
      ]);
      expect(requests[0]).toStrictEqual({
        payload: { session },
        idempotencyKey: `story-1-b1-${START + 10_000}`,
        options: { attempts: 5, backoff: { type: "exponential", delay: 5000, jitter: 0.2 } },
      });
    }).pipe(Effect.provide(StorySchedulingTestLayer)),
  );
});

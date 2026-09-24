import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, TestClock } from "effect";
import {
  DERIVED_POST_LINKS_WINDOW_MS,
  derivedPostLinksWindow,
  scheduleBindPostLinks,
} from "#agentMemorySync";

const POST_ID = "post-links-schedule";

const MENTION_RUN = { postId: POST_ID, derived: false };

const DERIVED_RUN = { postId: POST_ID, derived: true };

const postLinkJobs = Effect.gen(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return jobs.filter((job) => job.jobId === "bind-post-links");
});

const deduplicationIds = (jobs: ReadonlyArray<{ options: { deduplication?: { id: string } } }>) =>
  new Set(jobs.map((job) => job.options.deduplication?.id));

describe("derivedPostLinksWindow", () => {
  it("keeps one identifier inside a ten minute window and changes with the next one", () => {
    const start = DERIVED_POST_LINKS_WINDOW_MS * 4;
    const early = derivedPostLinksWindow({ now: start, postId: POST_ID });
    const late = derivedPostLinksWindow({
      now: start + DERIVED_POST_LINKS_WINDOW_MS - 1,
      postId: POST_ID,
    });
    const next = derivedPostLinksWindow({
      now: start + DERIVED_POST_LINKS_WINDOW_MS,
      postId: POST_ID,
    });

    expect(early.deduplication.id).toBe(late.deduplication.id);
    expect(early.deduplication.ttl).toBe(DERIVED_POST_LINKS_WINDOW_MS);
    expect(next.deduplication.id).not.toBe(early.deduplication.id);
  });

  it("runs at the end of the window so the last reply of a burst is included", () => {
    const start = DERIVED_POST_LINKS_WINDOW_MS * 4;

    expect(derivedPostLinksWindow({ now: start, postId: POST_ID }).delay).toBe(
      DERIVED_POST_LINKS_WINDOW_MS,
    );
    expect(
      derivedPostLinksWindow({ now: start + DERIVED_POST_LINKS_WINDOW_MS - 1, postId: POST_ID })
        .delay,
    ).toBe(1);
  });
});

describe("scheduleBindPostLinks", () => {
  it.effect("asks for one derived run across a burst of replies", () =>
    Effect.gen(function* () {
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "reply" });
      yield* TestClock.adjust("1 minutes");
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "reply" });
      yield* TestClock.adjust("1 minutes");
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "reply" });

      const jobs = yield* postLinkJobs;

      expect(jobs.map((job) => job.payload)).toEqual([
        MENTION_RUN,
        DERIVED_RUN,
        MENTION_RUN,
        DERIVED_RUN,
        MENTION_RUN,
        DERIVED_RUN,
      ]);
      expect(deduplicationIds([jobs[1], jobs[3], jobs[5]]).size).toBe(1);
      expect(jobs[1]?.options.deduplication?.ttl).toBe(DERIVED_POST_LINKS_WINDOW_MS);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect("asks for another derived run once the window has passed", () =>
    Effect.gen(function* () {
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "reply" });
      yield* TestClock.adjust("11 minutes");
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "reply" });

      const jobs = yield* postLinkJobs;

      expect(deduplicationIds([jobs[1], jobs[3]]).size).toBe(2);
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect("runs the derived pass immediately when the post itself changed", () =>
    Effect.gen(function* () {
      yield* scheduleBindPostLinks({ postId: POST_ID, trigger: "post" });

      const jobs = yield* postLinkJobs;

      expect(jobs.map((job) => job.payload)).toEqual([DERIVED_RUN]);
      expect(jobs[0]?.options.deduplication).toMatchObject({
        id: `bind-post-links:post:${POST_ID}`,
        ttl: 2000,
      });
    }).pipe(Effect.provide(BackgroundJobsTestLayer)),
  );
});

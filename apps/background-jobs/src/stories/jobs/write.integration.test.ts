import type { StoryPassReport } from "#stories/write/analytics";
import type { StoryWritePayload } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Duration, Effect, Layer, Option, Ref, TestClock } from "effect";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { StoryScheduling } from "#stories/scheduling";
import { NOTHING_APPLIED } from "#stories/write/apply";
import { passContext, passResult, rewriteNow } from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import {
  STORY_WRITE_WINDOW,
  storyWriteWindowKey,
  WRITE_STORY_JOB,
  WriteStoryPayload,
} from "./contract.ts";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "./testFixtures.ts";
import { guardStoryWrite, STORY_WRITE_BUSY_DELAY, storyWriterLockId } from "./write.ts";

const START = Date.parse("2026-10-24T09:00:00.000Z");

const WriteJobTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const conflictedReport: StoryPassReport = {
  pass: StoryPass.Audience(),
  result: passResult(passContext(), []),
  applied: { ...NOTHING_APPLIED, conflicted: true },
};

const unappliedReport: StoryPassReport = {
  pass: StoryPass.Audience(),
  result: passResult(passContext(), [rewriteNow()]),
  applied: {
    ...NOTHING_APPLIED,
    dropped: [{ index: 0, op: rewriteNow(), reason: "unsupported" }],
  },
};

const heldBackReport: StoryPassReport = {
  pass: StoryPass.Audience(),
  result: passResult(passContext(), [rewriteNow()]),
  applied: {
    ...NOTHING_APPLIED,
    dropped: [{ index: 0, op: rewriteNow(), reason: "uncovered" }],
  },
};

const writeJobs = scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

const seedStory = (lastWrittenAt: Option.Option<Date>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        title: "Launch",
        createdByKind: "agent",
        state: { create: { lastWrittenAt: Option.getOrNull(lastWrittenAt) } },
      },
      select: { id: true },
    }),
  );

const recordingWrite = (reports: ReadonlyArray<StoryPassReport> = []) =>
  Effect.map(Ref.make(0), (calls) => ({
    calls: Ref.get(calls),
    write: () =>
      Effect.as(
        Ref.update(calls, (count) => count + 1),
        reports,
      ),
  }));

const dueWindowPayload = (storyId: string, urgency: "urgent" | "normal") =>
  Effect.gen(function* () {
    const scheduling = yield* StoryScheduling;

    yield* scheduling.markStoryDirty({ storyId, urgency });

    const { payload } = Option.getOrThrow(Array.head(yield* writeJobs));

    yield* TestClock.setTime(payload.deadlineAt + 1);

    return payload;
  });

const manualPayload = (storyId: string): StoryWritePayload => ({
  storyId,
  reason: "manual",
  urgency: "urgent",
  deadlineAt: START,
});

describe("guardStoryWrite", () => {
  it.effect(
    "does nothing while the stories kill switch is off",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const recorder = yield* recordingWrite();

        const written = yield* guardStoryWrite({
          payload: manualPayload(story.id),
          write: recorder.write,
        }).pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
        );

        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
        expect(yield* writeJobs).toStrictEqual([]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops a capped window the kill switch skipped so new activity gets a fresh write",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* StoryScheduling;

        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const pastCap = START + Duration.toMillis(STORY_WRITE_WINDOW.maximumDuration) + 1;

        yield* scheduling.markStoryDirty({ storyId: story.id, urgency: "normal" });
        yield* TestClock.setTime(pastCap);
        yield* scheduling.markStoryDirty({ storyId: story.id, urgency: "normal" });

        const capped = Option.getOrThrow(Array.last(yield* writeJobs));
        const recorder = yield* recordingWrite();
        const written = yield* guardStoryWrite({
          payload: capped.payload,
          write: recorder.write,
        }).pipe(
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]]))),
        );
        const window = yield* readQuietWindow(storyWriteWindowKey(story.id));

        yield* scheduling.markStoryDirty({ storyId: story.id, urgency: "normal" });

        const next = Option.getOrThrow(Array.last(yield* writeJobs));

        expect(capped.payload.deadlineAt).toBe(
          START + Duration.toMillis(STORY_WRITE_WINDOW.maximumDuration),
        );
        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
        expect(window).toStrictEqual(Option.none());
        expect(next.idempotencyKey).not.toBe(capped.idempotencyKey);
        expect(next.payload.deadlineAt).toBe(
          pastCap + Duration.toMillis(STORY_WRITE_WINDOW.quietPeriod),
        );
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "drops the window of a story that stopped being live",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const payload = yield* dueWindowPayload(story.id, "normal");
        const recorder = yield* recordingWrite();

        yield* db.story.update({ where: { id: story.id }, data: { archivedAt: new Date(START) } });

        const written = yield* guardStoryWrite({ payload, write: recorder.write });
        const window = yield* readQuietWindow(storyWriteWindowKey(story.id));

        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
        expect(window).toStrictEqual(Option.none());
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "moves a due window inside the floor to the end of the floor",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const payload = yield* dueWindowPayload(story.id, "normal");
        const nowMs = payload.deadlineAt + 1;

        yield* Effect.flatMap(PrismaService, (db) =>
          db.storyState.update({
            where: { storyId: story.id },
            data: { lastWrittenAt: new Date(nowMs - Duration.toMillis(Duration.minutes(10))) },
          }),
        );

        const recorder = yield* recordingWrite();
        const written = yield* guardStoryWrite({ payload, write: recorder.write });
        const jobs = yield* writeJobs;

        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
        expect(jobs).toHaveLength(2);
        expect(Option.getOrThrow(Array.last(jobs))).toMatchObject({
          payload,
          delay: Duration.toMillis(Duration.minutes(20)),
        });
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "lets a manual update through the floor",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.some(new Date(START - 60_000)));
        const recorder = yield* recordingWrite();

        const written = yield* guardStoryWrite({
          payload: manualPayload(story.id),
          write: recorder.write,
        });

        expect(Option.map(written, ({ reason }) => reason)).toStrictEqual(Option.some("manual"));
        expect(yield* recorder.calls).toBe(1);
        expect(yield* writeJobs).toStrictEqual([]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "waits two minutes when another writer holds the story",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const recorder = yield* recordingWrite();
        const payload = manualPayload(story.id);

        const written = yield* Effect.scoped(
          Effect.zipRight(
            redis.synchronizedMutex(storyWriterLockId(story.id)).lock,
            guardStoryWrite({ payload, write: recorder.write }),
          ),
        );

        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
        expect(yield* writeJobs).toStrictEqual([
          expect.objectContaining({ payload, delay: Duration.toMillis(STORY_WRITE_BUSY_DELAY) }),
        ]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "completes the window, clears the urgent mark and the writing flag",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduling = yield* StoryScheduling;

        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const payload = yield* dueWindowPayload(story.id, "urgent");
        const writingDuringWrite = yield* Ref.make(false);

        const written = yield* guardStoryWrite({
          payload,
          write: () =>
            Effect.flatMap(
              db.storyState.findUniqueOrThrow({ where: { storyId: story.id } }),
              ({ writingSince }) =>
                Effect.as(Ref.set(writingDuringWrite, writingSince !== null), []),
            ),
        });
        const window = yield* readQuietWindow(storyWriteWindowKey(story.id));
        const state = yield* db.storyState.findUniqueOrThrow({ where: { storyId: story.id } });

        yield* scheduling.markStoryDirty({ storyId: story.id, urgency: "normal" });

        const next = Array.last(yield* writeJobs);

        expect(Option.isSome(written)).toBe(true);
        expect(yield* Ref.get(writingDuringWrite)).toBe(true);
        expect(state.writingSince).toBeNull();
        expect(window).toStrictEqual(Option.none());
        expect(Option.map(next, (job) => job.payload.urgency)).toStrictEqual(Option.some("normal"));
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "requeues the story two minutes out when a person's edit beat the writer",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const recorder = yield* recordingWrite([conflictedReport]);

        yield* guardStoryWrite({ payload: manualPayload(story.id), write: recorder.write });

        const jobs = yield* writeJobs;

        expect(jobs).toStrictEqual([
          expect.objectContaining({
            payload: {
              storyId: story.id,
              reason: "window",
              urgency: "normal",
              deadlineAt: START + Duration.toMillis(Duration.minutes(2)),
            },
            delay: Duration.toMillis(Duration.minutes(2)),
          }),
        ]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "requeues the story two minutes out when an accepted update changed nothing",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const recorder = yield* recordingWrite([unappliedReport]);

        yield* guardStoryWrite({ payload: manualPayload(story.id), write: recorder.write });

        const jobs = yield* writeJobs;

        expect(jobs).toStrictEqual([
          expect.objectContaining({
            payload: {
              storyId: story.id,
              reason: "window",
              urgency: "normal",
              deadlineAt: START + Duration.toMillis(Duration.minutes(2)),
            },
            delay: Duration.toMillis(Duration.minutes(2)),
          }),
        ]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "doesn't requeue a pass whose every op policy held back, since it would drop again",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const recorder = yield* recordingWrite([heldBackReport]);

        yield* guardStoryWrite({ payload: manualPayload(story.id), write: recorder.write });

        expect(yield* recorder.calls).toBe(1);
        expect(yield* writeJobs).toStrictEqual([]);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "stops requeueing after three conflicts until new activity or a clean write",
    () =>
      Effect.gen(function* () {
        const scheduling = yield* StoryScheduling;

        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const requeue = scheduling.requeueStoryWrite({ storyId: story.id });
        const clean = yield* recordingWrite();

        const capped = yield* Effect.all(Array.makeBy(4, () => requeue));

        yield* scheduling.markStoryDirty({ storyId: story.id, urgency: "normal" });

        const afterActivity = yield* Effect.all(Array.makeBy(4, () => requeue));

        yield* guardStoryWrite({ payload: manualPayload(story.id), write: clean.write });

        const afterCleanWrite = yield* requeue;

        expect(capped).toStrictEqual([true, true, true, false]);
        expect(afterActivity).toStrictEqual([true, true, true, false]);
        expect(afterCleanWrite).toBe(true);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips a window job that a newer window replaced",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(START);

        const story = yield* seedStory(Option.none());
        const payload = yield* dueWindowPayload(story.id, "normal");
        const recorder = yield* recordingWrite();

        const written = yield* guardStoryWrite({
          payload: { ...payload, deadlineAt: payload.deadlineAt - 1 },
          write: recorder.write,
        });

        expect(written).toStrictEqual(Option.none());
        expect(yield* recorder.calls).toBe(0);
      }).pipe(Effect.provide(WriteJobTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

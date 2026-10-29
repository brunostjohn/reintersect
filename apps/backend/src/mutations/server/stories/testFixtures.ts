import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import type { ResolvedStoryPassage, StoryEvidenceRefKind } from "#mutations/server/stories/types";
import { AddJobError } from "@reintersect/background-jobs/errors";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { canonicalizeTextAnchor } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Layer, Option, Order } from "effect";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { StoryPassages } from "#mutations/server/stories/passages";
import { StorySchedulerLive } from "#mutations/server/stories/scheduler";

export interface StoryPassageRun {
  readonly storyId: string;
  readonly blockId: string;
  readonly gate: StoryGate | null;
  readonly text: string;
}

export interface UngatedStoryRead {
  readonly storyId: string;
  readonly read: StoryReadResult;
}

export const storyPassagesTest = (
  runs: ReadonlyArray<StoryPassageRun>,
  ungated: ReadonlyArray<UngatedStoryRead> = [],
) =>
  Layer.succeed(StoryPassages, {
    blockGate: ({ storyId, blockId }) =>
      Effect.succeed(
        Option.map(
          Array.findFirst(runs, (run) => run.storyId === storyId && run.blockId === blockId),
          ({ gate }) => gate,
        ),
      ),
    passage: ({ storyId, anchor }) =>
      Effect.succeed(
        Array.findFirst(runs, (run) => {
          if (run.storyId !== storyId || run.blockId !== anchor.blockId)
            return Option.none<ResolvedStoryPassage>();

          const resolution = canonicalizeTextAnchor({ text: run.text, anchor });

          return resolution._tag === "canonical"
            ? Option.some<ResolvedStoryPassage>({
                anchor: { blockId: run.blockId, ...resolution.anchor },
                gate: run.gate,
              })
            : Option.none<ResolvedStoryPassage>();
        }),
      ),
    ungatedStory: (storyId) =>
      Effect.succeed(
        Option.map(
          Array.findFirst(ungated, (story) => story.storyId === storyId),
          ({ read }) => read,
        ),
      ),
  });

export const runStoryMutation = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  runs: ReadonlyArray<StoryPassageRun> = [],
) => runInServerTransaction(effect).pipe(Effect.provide(storyPassagesTest(runs)), Effect.exit);

export const storyJobs = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
    Effect.map(getScheduledJobs, (jobs) =>
      Array.map(
        Array.filter(jobs, (job) => job.jobId === jobId),
        ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
      ),
    ),
  );

const evidenceKey = (kind: string, id: string) => `${kind}:${id}`;

export const evidenceKeys = (refs: ReadonlyArray<readonly [StoryEvidenceRefKind, string]>) =>
  Array.sort(
    Array.map(refs, ([kind, id]) => evidenceKey(kind, id)),
    Order.string,
  );

export const purgedEvidence = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.sort(
      Array.flatMap(jobs, (job) =>
        job.jobId === "purge-story-evidence"
          ? Array.map(job.payload.refs, ({ kind, id }) => evidenceKey(kind, id))
          : Array.empty<string>(),
      ),
      Order.string,
    ),
  ),
);

const failJob = () =>
  Effect.fail(new AddJobError({ jobId: "purge-story-evidence", originalError: Option.none() }));

const redisDown = () =>
  Effect.fail(new RedisError({ cause: new RedisGenericCause({ message: "Redis is down" }) }));

export const FailingStoryScheduling = Layer.succeed(
  StoryScheduling,
  StoryScheduling.make({
    markStoryDirty: redisDown,
    scheduleStoryWindow: failJob,
    deferStoryWrite: failJob,
    requeueStoryWrite: failJob,
    clearConflictRequeues: redisDown,
    clearUrgentMark: redisDown,
    requestStoryWrite: failJob,
    requestDetection: failJob,
    requestEvidencePurge: failJob,
    requestRegate: failJob,
    requestStorySearchSync: failJob,
    requestBrief: redisDown,
    requestAgentRun: failJob,
    requestEditRecord: failJob,
    requestMerge: failJob,
    assignUnits: failJob,
    sweepOrganizations: failJob,
    continueSweep: failJob,
  }),
);

export const FailingStorySchedulerLive = StorySchedulerLive.pipe(
  Layer.provide(FailingStoryScheduling),
);

export const storyEvents = (event: string) =>
  Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
    Effect.map(getCapturedEvents, (captured) =>
      Array.map(
        Array.filter(captured, (message) => message.event === event),
        ({ properties }) => properties,
      ),
    ),
  );

export const storyLabelsOf = Effect.fn("test.storyLabelsOf")(function* (storyId: string) {
  const db = yield* PrismaService;

  const steers = yield* db.storySteer.findMany({
    where: { storyId },
    orderBy: { createdAt: "asc" },
  });
  const corrections = yield* db.storyCorrection.findMany({
    where: { storyId },
    orderBy: { createdAt: "asc" },
  });

  return { steers, corrections };
});

import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Number, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { storiesJobsEnabled } from "#stories/config";
import {
  DISTILL_STORY_JOB,
  STORY_DISTILL_JOB_OPTIONS,
  STORY_DISTILL_LOOKBACK,
  STORY_DISTILL_NIGHTLY_BUCKET,
  STORY_DISTILL_OVER_BUDGET_LOOKBACK,
} from "./contract.ts";

const STORY_DISTILL_FAN_OUT_CONCURRENCY = 4;

const LIVE = { dismissedAt: null, mergedIntoStoryId: null, archivedAt: null } as const;

export const nightlyDistillKey = (storyId: string, nowMs: number) =>
  `${storyId}-nightly-${Math.floor(nowMs / Duration.toMillis(STORY_DISTILL_NIGHTLY_BUCKET))}`;

interface OrgDistillOptions {
  readonly organizationId: string;
  readonly nowMs: number;
}

const scheduleOrgDistills = Effect.fn("stories.distill.fanOutOrg")(function* ({
  organizationId,
  nowMs,
}: OrgDistillOptions) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const since = new Date(nowMs - Duration.toMillis(STORY_DISTILL_LOOKBACK));
  const overBudget = yield* db.storyTaskLog.findMany({
    where: {
      organizationId,
      task: "distill",
      createdAt: { gte: new Date(nowMs - Duration.toMillis(STORY_DISTILL_OVER_BUDGET_LOOKBACK)) },
      output: { path: ["overBudget"], equals: true },
    },
    distinct: ["storyId"],
    select: { storyId: true },
  });
  const stories = yield* db.story.findMany({
    where: {
      ...LIVE,
      organizationId,
      OR: [
        { lastActivityAt: { gte: since } },
        { sources: { some: { lastActivityAt: { gte: since } } } },
        { steers: { some: { createdAt: { gte: since } } } },
        { revisions: { some: { at: { gte: since }, reason: { not: "distill" } } } },
        {
          id: {
            in: Array.filterMap(overBudget, ({ storyId }) => Option.fromNullable(storyId)),
          },
        },
      ],
    },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  yield* Effect.forEach(
    stories,
    ({ id }) =>
      schedule(DISTILL_STORY_JOB, {
        payload: { organizationId, storyId: id, trigger: "nightly", requestedAt: nowMs },
        idempotencyKey: nightlyDistillKey(id, nowMs),
        ...STORY_DISTILL_JOB_OPTIONS,
      }),
    { discard: true },
  );

  return stories.length;
});

export const runDistillFanOut = Effect.gen(function* () {
  const db = yield* PrismaService;

  const enabled = yield* storiesJobsEnabled;

  if (!enabled) {
    return yield* Effect.logInfo("Stories jobs are off; skipped the nightly story distill");
  }

  const nowMs = yield* Clock.currentTimeMillis;
  const organizations = yield* db.story.findMany({
    where: LIVE,
    distinct: ["organizationId"],
    orderBy: { organizationId: "asc" },
    select: { organizationId: true },
  });

  const scheduled = yield* Effect.forEach(
    organizations,
    ({ organizationId }) => scheduleOrgDistills({ organizationId, nowMs }),
    { concurrency: STORY_DISTILL_FAN_OUT_CONCURRENCY },
  );

  yield* Effect.annotateCurrentSpan({
    "stories.distill.organizations": organizations.length,
    "stories.distill.stories": Number.sumAll(scheduled),
  });
}).pipe(Effect.withSpan("stories.distill.fanOut"));

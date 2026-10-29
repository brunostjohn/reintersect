import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Order } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  STORY_BRIEF_JOB_OPTIONS,
  STORY_BRIEF_LOOKBACK,
  WRITE_STORY_BRIEF_JOB,
} from "./contract.ts";

const STORY_BRIEF_FAN_OUT_CONCURRENCY = 4;

const NIGHTLY_BUCKET = Duration.days(1);

export const fanOutNightlyBriefs = Effect.gen(function* () {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  const active = yield* db.story.findMany({
    where: {
      dismissedAt: null,
      mergedIntoStoryId: null,
      archivedAt: null,
      lastActivityAt: { gte: new Date(nowMs - Duration.toMillis(STORY_BRIEF_LOOKBACK)) },
    },
    distinct: ["organizationId"],
    orderBy: { organizationId: "asc" },
    select: { organizationId: true },
  });
  const briefed = yield* db.memberStoryBrief.findMany({
    distinct: ["organizationId"],
    orderBy: { organizationId: "asc" },
    select: { organizationId: true },
  });
  const organizationIds = Array.sort(
    Array.dedupe(Array.map([...active, ...briefed], ({ organizationId }) => organizationId)),
    Order.string,
  );
  const bucket = Math.floor(nowMs / Duration.toMillis(NIGHTLY_BUCKET));

  yield* Effect.forEach(
    organizationIds,
    (organizationId) =>
      schedule(WRITE_STORY_BRIEF_JOB, {
        payload: { organizationId, trigger: "nightly", windowEndedAt: nowMs },
        idempotencyKey: `${organizationId}-nightly-${bucket}`,
        ...STORY_BRIEF_JOB_OPTIONS,
      }),
    { concurrency: STORY_BRIEF_FAN_OUT_CONCURRENCY, discard: true },
  );
  yield* Effect.annotateCurrentSpan("stories.brief.organizations", organizationIds.length);
}).pipe(Effect.withSpan("stories.brief.fanOut"));

import type { Cause } from "effect";
import type { DistillPassReport, DistillStory, DistillStoryInput } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { audienceOf } from "#stories/assign/candidates";
import { storyStanding } from "#stories/assign/rows";
import { storiesJobsEnabled } from "#stories/config";
import { storyWriterLockId } from "#stories/jobs/write";
import { captureStoryDistilled } from "./analytics.ts";
import {
  DISTILL_STORY_JOB,
  STORY_DISTILL_BUSY_DELAY,
  STORY_DISTILL_JOB_OPTIONS,
} from "./contract.ts";
import { distillStoryDoc } from "./doc.ts";
import { distillGuidance } from "./guidance.ts";
import { NOTHING_TO_REFRESH, refreshStaleNow } from "./now.ts";
import { lengthReport, recordDistillStage } from "./report.ts";

const DISTILL_STORY_SELECT = {
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  title: true,
  mergedIntoStoryId: true,
  archivedAt: true,
  dismissedAt: true,
} satisfies Prisma.StorySelect;

const loadDistillStory = Effect.fn("stories.distill.story")(function* (storyId: string) {
  const db = yield* PrismaService;

  const row = yield* db.story.findUnique({ where: { id: storyId }, select: DISTILL_STORY_SELECT });

  return pipe(
    Option.fromNullable(row),
    Option.filter((story) => storyStanding(story) === "live"),
    Option.flatMap((story) =>
      Option.map(
        audienceOf(story),
        (audience): DistillStory => ({
          organizationId: story.organizationId,
          storyId,
          audience,
          title: story.title,
          circleId: Option.filter(
            Option.fromNullable(story.audienceTeamId),
            () => story.audienceKind === "circle",
          ),
        }),
      ),
    ),
  );
});

const skipDoc = (storyId: string, why: string) =>
  Effect.as(
    Effect.logInfo("Skipped distilling a story's document", { storyId, why }),
    Array.empty<DistillPassReport>(),
  );

interface DistillStagesOptions {
  readonly story: DistillStory;
  readonly payload: DistillStoryInput;
}

const distillStages = Effect.fn("stories.distill.stages")(function* ({
  story,
  payload,
}: DistillStagesOptions) {
  const { storyId } = story;

  const guidance = yield* distillGuidance(story);
  const reports = yield* distillStoryDoc(story).pipe(
    Effect.catchTags({
      StoryCollabNotConfiguredError: () => skipDoc(storyId, "collab not configured"),
      StoryCollabNotFoundError: () => skipDoc(storyId, "no document yet"),
      StoryCollabRejectedError: () => skipDoc(storyId, "owner rejected the write"),
      StoryCollabDecodeError: () => skipDoc(storyId, "unreadable owner reply"),
      StoryPassStoryNotFoundError: () => skipDoc(storyId, "story gone"),
    }),
  );
  const now = yield* Option.match(Array.head(reports), {
    onNone: () => Effect.succeed(NOTHING_TO_REFRESH),
    onSome: (report) => refreshStaleNow({ storyId, report }),
  });

  yield* recordDistillStage({ story, output: lengthReport(reports, now) }).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(reports)),
  );
  yield* captureStoryDistilled({ story, requestedAt: payload.requestedAt, guidance, reports });
  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.distill.trigger": payload.trigger,
    "stories.distill.steers": guidance.steersDistilled,
    "stories.distill.passes": reports.length,
    "stories.distill.now_requested": now.overBudget || now.stale || now.cleaned,
  });
});

export const runStoryDistill = Effect.fn("stories.distill.run")(function* (
  payload: DistillStoryInput,
) {
  const redis = yield* RedisClientService;
  const schedule = yield* BackgroundJobs;

  const { storyId } = payload;
  const enabled = yield* storiesJobsEnabled;

  if (!enabled) {
    return yield* Effect.logInfo("Stories jobs are off; skipped a story distill", { storyId });
  }

  const story = yield* loadDistillStory(storyId);

  if (Option.isNone(story)) {
    return yield* Effect.logInfo("Skipped distilling a story that isn't live", { storyId });
  }

  const locked = yield* redis.synchronizedMutex(storyWriterLockId(storyId)).lock.pipe(
    Effect.as(true),
    Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
  );

  if (!locked) {
    const nowMs = yield* Clock.currentTimeMillis;

    return yield* schedule(DISTILL_STORY_JOB, {
      payload,
      idempotencyKey: `${storyId}-${payload.trigger}-busy-${nowMs}`,
      delay: Duration.toMillis(STORY_DISTILL_BUSY_DELAY),
      ...STORY_DISTILL_JOB_OPTIONS,
    }).pipe(Effect.asVoid);
  }

  yield* distillStages({ story: story.value, payload });
}, Effect.scoped);

export const logStoryDistillFailure = (payload: DistillStoryInput, cause: Cause.Cause<unknown>) =>
  Effect.logError("Couldn't distill a story; its steers stay undistilled for the next run", {
    storyId: payload.storyId,
    trigger: payload.trigger,
    cause,
  });

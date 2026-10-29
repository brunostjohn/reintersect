import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider } from "#__test__/index";
import {
  STORY_BRIEF_VIEWER_BUCKET,
  storyBriefServerMutators,
} from "#mutations/server/stories/brief";
import { runStoryMutation, storyJobs } from "#mutations/server/stories/testFixtures";

const requestBrief = storyBriefServerMutators.requestBrief.effect({ args: {}, ctx: BRUNO_CTX });

describe("[zero.server] stories.requestBrief", () => {
  it.live(
    "asks the worker for this reader's brief once per window and never once one exists",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const nowMs = yield* Clock.currentTimeMillis;

        const bucketMs = Duration.toMillis(STORY_BRIEF_VIEWER_BUCKET);
        const bucket = Math.floor(nowMs / bucketMs);

        expect(yield* runStoryMutation(requestBrief)).toStrictEqual(Exit.void);
        expect(yield* runStoryMutation(requestBrief)).toStrictEqual(Exit.void);
        expect(yield* storyJobs("write-story-brief")).toStrictEqual([
          {
            payload: {
              organizationId: BRUNO_CTX.orgId,
              trigger: "viewer",
              memberId: BRUNO_CTX.memberId,
              windowEndedAt: bucket * bucketMs,
            },
            idempotencyKey: `${BRUNO_CTX.memberId}-viewer-${bucket}`,
          },
          {
            payload: {
              organizationId: BRUNO_CTX.orgId,
              trigger: "viewer",
              memberId: BRUNO_CTX.memberId,
              windowEndedAt: bucket * bucketMs,
            },
            idempotencyKey: `${BRUNO_CTX.memberId}-viewer-${bucket}`,
          },
        ]);

        yield* db.memberStoryBrief.create({
          data: {
            organizationId: BRUNO_CTX.orgId,
            memberId: BRUNO_CTX.memberId,
            signatureKey: "brief-request",
            windowEndedAt: new Date(nowMs),
            status: "ready",
            sentences: [],
          },
        });

        expect(yield* runStoryMutation(requestBrief)).toStrictEqual(Exit.void);
        expect(yield* storyJobs("write-story-brief")).toHaveLength(2);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

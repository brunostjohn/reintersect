import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, postClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Array, Clock, ConfigProvider, Effect, Layer, Option, Redacted } from "effect";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { CircleChatPeriodicSchedulingTest } from "#circleChat/periodicScheduling";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";
import { StructuringSchedulingLive } from "./scheduler.ts";
import { StructuringScheduling } from "./scheduling.ts";

export const TEAM_ID = ALL_HANDS_TEAM_ID;

export const CASCADE_ONLY = [
  ["AI_STRUCTURING_PLACEMENT_PRIMARY", "cascade"],
  ["AI_STRUCTURING_PLACEMENT_SHADOW", "none"],
] as const;

export const StructuringTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  PosthogTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(DormantCardSearch, new DormantCardSearch({ search: () => Effect.succeed([]) })),
  StructuringSchedulingLive.pipe(
    Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
  ),
  CircleChatPeriodicSchedulingTest,
  NotificationsTestLayer,
  TypeSafeUnconfiguredTestLayer,
);

export const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

export const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

export const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

export interface SendOptions {
  readonly text: string;
  readonly postId?: string;
  readonly replyToMessageId?: string;
  readonly createdAt?: number;
}

export const send = Effect.fn("test.send")(function* ({
  text,
  postId,
  replyToMessageId,
  createdAt = Date.now(),
}: SendOptions) {
  const id = createId();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
      replyToMessageId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

export const scheduledJobs = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) => getScheduledJobs).pipe(
    Effect.map(Array.filter((job) => job.jobId === jobId)),
  );

export const advanceWindowsNow = Effect.gen(function* () {
  const scheduling = yield* StructuringScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const window = {
    teamId: TEAM_ID,
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
    restartKey: Option.none<string>(),
  };

  yield* scheduling.advancePlace(window);
  yield* scheduling.advanceBatch(window);
});

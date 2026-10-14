import { OpenRouterClient } from "@effect/ai-openrouter";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  RedisTestLayer,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, TestClock } from "effect";
import {
  CircleChatPeriodicSchedulingTest,
  CircleChatSchedulingRecorder,
} from "#circleChat/periodicScheduling";
import { ExtractCircleChatSmalltalkMemory } from "#jobs/extractCircleChatSmalltalkMemory";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncScheduler } from "#services/searchSync";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { TypeSafeUnconfiguredTestLayer } from "#testFixtures/typeSafe";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
  ),
  RedisTestLayer,
  AiObservabilityDisabled,
  UserModelCredentialsTestLayer,
  MemorySchedulingNoop,
  TypeSafeUnconfiguredTestLayer,
  CircleChatPeriodicSchedulingTest,
  Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(SearchSyncScheduler, { scheduleMemorySync: () => Effect.void } as never),
);

describe("ExtractCircleChatSmalltalkMemory", () => {
  it.effect(
    "fans the nightly sweep out to each chat circle with recent small talk",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* CircleChatSchedulingRecorder;

        const id = createId();

        yield* TestClock.setTime(NOW);
        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id,
            eventId: createUlid(NOW - 60 * 60_000),
            createdAt: NOW - 60 * 60_000,
            content: textDocument("happy friday everyone"),
          },
          ctx: BRUNO_CTX,
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id },
          data: { filing: "machine" },
        });
        yield* ExtractCircleChatSmalltalkMemory.run({ trigger: "sweep" }, Option.none());

        expect(yield* Ref.get(recorder)).toEqual([
          { job: "smalltalkRun", teamId: ALL_HANDS_TEAM_ID, trigger: "sweep", key: "2026-10-10" },
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

import type { ScheduleDeferredProfileRefreshOptions } from "#memory/scheduling";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { MeilisearchTestLayer, makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { RefreshMemoryProfile } from "#jobs/refreshMemoryProfile";
import { MEMORY_PROFILE_REFRESH_INTERVAL_MS, MemoryScheduling } from "#memory/scheduling";
import { GithubCoding } from "#services/githubCoding";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const MODEL_SUMMARY = "Bruno wants short answers with the code first.";
const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const HOUR_MS = 3_600_000;

const textMocks = vi.hoisted(() => ({ calls: 0, text: "" }));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: () =>
      EffectRuntime.sync(() => {
        textMocks.calls += 1;

        return { text: textMocks.text };
      }),
  };
});

const deferred: ScheduleDeferredProfileRefreshOptions[] = [];

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      Layer.succeed(GithubCoding, {} as never),
      Layer.succeed(RedisClientService, {
        get: () => Effect.succeed(null),
        set: () => Effect.succeed(true),
      } as never),
      Layer.succeed(MemoryScheduling, {
        ...memorySchedulingNoop,
        scheduleDeferredProfileRefresh: (options) => Effect.sync(() => void deferred.push(options)),
      }),
      KeyValueStore.layerMemory,
      makeUserModelCredentialsTestLayer({ models: [] }),
      AiObservabilityDisabled,
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

const memberProfile = Effect.fn("test.memberProfile")(function* () {
  const db = yield* PrismaService;

  return yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
    where: {
      organizationId_scopeKey: {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: MEMBER_SCOPE_KEY,
      },
    },
  });
});

interface StaleProfileOptions {
  readonly clearSummarizedAt: boolean;
}

const staleMemberProfile = Effect.fn("test.staleMemberProfile")(function* ({
  clearSummarizedAt,
}: StaleProfileOptions) {
  const db = yield* PrismaService;

  textMocks.calls = 0;
  textMocks.text = MODEL_SUMMARY;
  deferred.length = 0;
  yield* db.agentMemoryScopeProfile.updateMany({
    where: { organizationId: REINTERSECT_ORG_ID, scopeKey: MEMBER_SCOPE_KEY },
    data: {
      factsRevision: { increment: 1 },
      ...(clearSummarizedAt ? { summarizedAt: null } : {}),
    },
  });

  const { summarizedAt } = yield* memberProfile();

  return Option.fromNullable(summarizedAt);
});

const refreshMember = (bypassThrottle: boolean) =>
  RefreshMemoryProfile.run(
    { bypassThrottle, organizationId: REINTERSECT_ORG_ID, scopeKey: MEMBER_SCOPE_KEY },
    Option.none(),
  );

describe("RefreshMemoryProfile", () => {
  it.effect(
    "refreshes the scope named by the payload once its last summary is older than the interval",
    () =>
      Effect.gen(function* () {
        const summarizedAt = yield* staleMemberProfile({ clearSummarizedAt: false });

        yield* TestClock.setTime(
          Option.getOrThrow(summarizedAt).getTime() + MEMORY_PROFILE_REFRESH_INTERVAL_MS,
        );
        yield* refreshMember(false);

        const profile = yield* memberProfile();

        expect(textMocks.calls).toBe(1);
        expect(profile.summary).toBe(MODEL_SUMMARY);
        expect(profile.summaryKind).toBe("model");
        expect(deferred).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "defers a scope summarized within the interval instead of calling the model",
    () =>
      Effect.gen(function* () {
        const summarizedAt = yield* staleMemberProfile({ clearSummarizedAt: false });

        yield* TestClock.setTime(Option.getOrThrow(summarizedAt).getTime() + HOUR_MS);
        yield* refreshMember(false);

        expect(textMocks.calls).toBe(0);
        expect(deferred).toStrictEqual([
          {
            delayMs: MEMORY_PROFILE_REFRESH_INTERVAL_MS - HOUR_MS,
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: MEMBER_SCOPE_KEY,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a recently summarized scope at once when content was removed",
    () =>
      Effect.gen(function* () {
        const summarizedAt = yield* staleMemberProfile({ clearSummarizedAt: false });

        yield* TestClock.setTime(Option.getOrThrow(summarizedAt).getTime() + HOUR_MS);
        yield* refreshMember(true);

        expect(textMocks.calls).toBe(1);
        expect((yield* memberProfile()).summary).toBe(MODEL_SUMMARY);
        expect(deferred).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a scope that was never summarized right away",
    () =>
      Effect.gen(function* () {
        const summarizedAt = yield* staleMemberProfile({ clearSummarizedAt: true });

        yield* refreshMember(false);

        expect(summarizedAt).toStrictEqual(Option.none());
        expect(textMocks.calls).toBe(1);
        expect(deferred).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a scope key it cannot parse",
    () =>
      Effect.gen(function* () {
        textMocks.calls = 0;
        textMocks.text = MODEL_SUMMARY;

        yield* RefreshMemoryProfile.run(
          { bypassThrottle: false, organizationId: REINTERSECT_ORG_ID, scopeKey: "galaxy:42" },
          Option.none(),
        );

        const profile = yield* memberProfile();

        expect(textMocks.calls).toBe(0);
        expect(profile.summary).not.toBe(MODEL_SUMMARY);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

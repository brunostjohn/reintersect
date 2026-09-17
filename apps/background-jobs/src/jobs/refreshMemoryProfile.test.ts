import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { MeilisearchTestLayer, makeUserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { RefreshMemoryProfile } from "#jobs/refreshMemoryProfile";
import { GithubCoding } from "#services/githubCoding";

const MODEL_SUMMARY = "Bruno wants short answers with the code first.";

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
        scopeKey: `member:${BRUNO_MEMBER_ID}`,
      },
    },
  });
});

describe("RefreshMemoryProfile", () => {
  it.effect(
    "refreshes the scope named by the payload",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        textMocks.calls = 0;
        textMocks.text = MODEL_SUMMARY;
        yield* db.agentMemoryScopeProfile.updateMany({
          where: { organizationId: REINTERSECT_ORG_ID, scopeKey: `member:${BRUNO_MEMBER_ID}` },
          data: { factsRevision: { increment: 1 } },
        });
        yield* RefreshMemoryProfile.run(
          { organizationId: REINTERSECT_ORG_ID, scopeKey: `member:${BRUNO_MEMBER_ID}` },
          Option.none(),
        );

        const profile = yield* memberProfile();

        expect(textMocks.calls).toBe(1);
        expect(profile.summary).toBe(MODEL_SUMMARY);
        expect(profile.summaryKind).toBe("model");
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
          { organizationId: REINTERSECT_ORG_ID, scopeKey: "galaxy:42" },
          Option.none(),
        );

        const profile = yield* memberProfile();

        expect(textMocks.calls).toBe(0);
        expect(profile.summary).not.toBe(MODEL_SUMMARY);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

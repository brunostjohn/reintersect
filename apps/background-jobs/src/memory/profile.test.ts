import type { MemoryScope } from "@reintersect/agent-memory";
import type { ModelDetails } from "@reintersect/effect/schema";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService, REINTERSECT_REPOSITORY_ID } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import {
  MeilisearchTestLayer,
  makeUserModelCredentialsTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import {
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { CodingRepositoryNotFoundError } from "#ai/tools/coding/errors";
import { refreshScopeProfile } from "#memory/profile";
import { GithubCoding } from "#services/githubCoding";

const MODEL_SUMMARY = "The circle owns onboarding and ships one change at a time.";
const MEMBER_SUMMARY = "Bruno reviews the diff before he ships and keeps the pull request small.";
const SECRET_SUMMARY = "The circle deploys with GITHUB_TOKEN=ghp_01234567890123456789 exported.";
const CIRCLE_FACTS = [
  "The circle reviews every onboarding change before it ships.",
  "The circle keeps its retro notes in the launch conversation.",
];

interface OpenRouterCall {
  readonly prompt: string;
  readonly reasoningEffort: string | undefined;
}

const textMocks = vi.hoisted(() => ({
  calls: [] as OpenRouterCall[],
  fail: false,
  text: "",
}));
const subscriptionMocks = vi.hoisted(() => ({ calls: [] as string[], fail: false, text: "" }));
const repositoryAccess = vi.hoisted(() => ({ found: true }));

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: ({
      prompt,
      reasoningEffort,
    }: {
      readonly prompt: string;
      readonly reasoningEffort?: string;
    }) =>
      EffectRuntime.suspend(() => {
        textMocks.calls.push({ prompt, reasoningEffort });

        return textMocks.fail
          ? EffectRuntime.fail(new original.GenerateTextError({ originalError: "model refused" }))
          : EffectRuntime.succeed({ text: textMocks.text });
      }),
  };
});

vi.mock("#ai/subscription/generateText", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    generateSubscriptionText: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.suspend(() => {
        subscriptionMocks.calls.push(prompt);

        return subscriptionMocks.fail
          ? EffectRuntime.fail({
              _tag: "SubscriptionAdapterUnavailable",
              message: "the subscription adapter could not be prepared",
            })
          : EffectRuntime.succeed({
              text: subscriptionMocks.text,
              usage: { inputTokens: 128, outputTokens: 64 },
              durationMs: 12,
            });
      }),
  };
});

const StubsLayer = Layer.succeed(GithubCoding, {
  accessRepository: ({ repositoryId }: { readonly repositoryId: string }) =>
    repositoryAccess.found
      ? Effect.succeed({ repository: { repositoryId } })
      : Effect.fail(
          new CodingRepositoryNotFoundError({
            repositoryId,
            message: "Reintersect doesn't have access to this repository on GitHub.",
          }),
        ),
} as never);

const MEMBER_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-4-5",
  displayName: "Claude Haiku 4.5",
  createdAt: "2025-10-01T00:00:00Z",
  reasoningEfforts: ["low", "medium", "high"],
};

const RedisStub = Layer.succeed(RedisClientService, {
  get: () => Effect.succeed(null),
  set: () => Effect.succeed(true),
} as never);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      StubsLayer,
      AiObservabilityDisabled,
      RedisStub,
      KeyValueStore.layerMemory,
      makeUserModelCredentialsTestLayer({ models: [MEMBER_MODEL] }),
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId,
});

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const REPOSITORY_SCOPE: MemoryScope = {
  kind: "repository",
  organizationId: REINTERSECT_ORG_ID,
  repositoryId: REINTERSECT_REPOSITORY_ID,
  repositoryFullName: null,
};

interface MockAnswers {
  readonly openRouter: string | null;
  readonly subscription: string | null;
}

const modelsAnswer = ({ openRouter, subscription }: MockAnswers) =>
  Effect.sync(() => {
    textMocks.calls.length = 0;
    textMocks.fail = openRouter === null;
    textMocks.text = openRouter ?? "";
    subscriptionMocks.calls.length = 0;
    subscriptionMocks.fail = subscription === null;
    subscriptionMocks.text = subscription ?? "";
    repositoryAccess.found = true;
  });

const modelAnswers = (text: string) => modelsAnswer({ openRouter: text, subscription: text });

const modelFails = modelsAnswer({ openRouter: null, subscription: null });

const storedProfile = Effect.fn("test.storedProfile")(function* (scopeKey: string) {
  const db = yield* PrismaService;

  return yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
    where: { organizationId_scopeKey: { organizationId: REINTERSECT_ORG_ID, scopeKey } },
  });
});

interface SeedCircleOptions {
  readonly factsRevision: number;
  readonly summarizedRevision: number;
  readonly summary: string;
  readonly summaryKind: string;
  readonly teamId: string;
}

const seedCircleProfile = Effect.fn("test.seedCircleProfile")(function* ({
  factsRevision,
  summarizedRevision,
  summary,
  summaryKind,
  teamId,
}: SeedCircleOptions) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    CIRCLE_FACTS,
    (text, index) =>
      db.agentMemory
        .create({
          data: {
            id: `${teamId}-memory-${index}`,
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "circle",
            scopeKey: `circle:${teamId}`,
            teamId,
            kind: "knowledge",
            text,
            contentHash: `${teamId}-${index}`,
            createdAt: new Date(`2026-09-1${index}T10:00:00.000Z`),
          },
        })
        .pipe(
          Effect.andThen(
            db.agentMemoryProvenance.create({
              data: {
                id: `${teamId}-provenance-${index}`,
                memoryId: `${teamId}-memory-${index}`,
                sourceKind: "agentConversation",
                sourceKey: `agentConversation:${teamId}:${index}`,
                authorMemberId: BRUNO_MEMBER_ID,
                observedAt: new Date(`2026-09-1${index}T10:00:00.000Z`),
              },
            }),
          ),
        ),
    { concurrency: 1, discard: true },
  );
  yield* db.agentMemoryScopeProfile.create({
    data: {
      id: `${teamId}-profile`,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      summary,
      summaryKind,
      factsRevision,
      summarizedRevision,
    },
  });
});

describe("refreshScopeProfile", () => {
  it.effect(
    "skips a scope the model already summarized at the current revision",
    () =>
      Effect.gen(function* () {
        yield* modelAnswers(MODEL_SUMMARY);
        yield* seedCircleProfile({
          factsRevision: 2,
          summarizedRevision: 2,
          summary: "The circle already has a model summary.",
          summaryKind: "model",
          teamId: BRUNO_TEAM_ID,
        });
        yield* refreshScopeProfile({ scope: circleScope(BRUNO_TEAM_ID) });

        const profile = yield* storedProfile(`circle:${BRUNO_TEAM_ID}`);

        expect(textMocks.calls).toEqual([]);
        expect(profile.summary).toBe("The circle already has a model summary.");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the member summary from the member's own subscription",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* modelsAnswer({ openRouter: MODEL_SUMMARY, subscription: MEMBER_SUMMARY });
        yield* db.agentMemoryScopeProfile.updateMany({
          where: { organizationId: REINTERSECT_ORG_ID, scopeKey: `member:${BRUNO_MEMBER_ID}` },
          data: { factsRevision: { increment: 1 } },
        });
        yield* refreshScopeProfile({ scope: MEMBER_SCOPE });

        const profile = yield* storedProfile(`member:${BRUNO_MEMBER_ID}`);
        const events = yield* posthog.getCapturedEvents;
        const refreshed = events.find(
          ({ event, properties }) =>
            event === "agent_memory_profile_refreshed" &&
            properties?.target_member_id === BRUNO_MEMBER_ID,
        );

        expect(subscriptionMocks.calls).toHaveLength(1);
        expect(subscriptionMocks.calls[0]).toContain(
          "Bruno wants short answers with the code first.",
        );
        expect(textMocks.calls).toEqual([]);
        expect(profile.summary).toBe(MEMBER_SUMMARY);
        expect(profile.summaryKind).toBe("model");
        expect(profile.summaryModel).toBe(`AnthropicClaudeCode:${MEMBER_MODEL.id}`);
        expect(profile.summarizedRevision).toBe(profile.factsRevision);
        expect(refreshed?.properties).toMatchObject({
          billed_to: "member_subscription",
          model_id: `AnthropicClaudeCode:${MEMBER_MODEL.id}`,
          model_provider: "AnthropicClaudeCode",
          scope_kind: "member",
          summary_kind: "model",
          summary_length: MEMBER_SUMMARY.length,
          prompt_version: expect.any(String),
        });
        expect(refreshed?.properties?.subscription_fallback_reason).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back through OpenRouter to the deterministic profile when the subscription fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* modelsAnswer({ openRouter: null, subscription: null });
        yield* db.agentMemoryScopeProfile.updateMany({
          where: { organizationId: REINTERSECT_ORG_ID, scopeKey: `member:${BRUNO_MEMBER_ID}` },
          data: { factsRevision: { increment: 1 } },
        });
        yield* refreshScopeProfile({ scope: MEMBER_SCOPE });

        const profile = yield* storedProfile(`member:${BRUNO_MEMBER_ID}`);
        const events = yield* posthog.getCapturedEvents;
        const refreshed = events.find(
          ({ event, properties }) =>
            event === "agent_memory_profile_refreshed" &&
            properties?.target_member_id === BRUNO_MEMBER_ID,
        );

        expect(subscriptionMocks.calls).toHaveLength(1);
        expect(textMocks.calls).toHaveLength(1);
        expect(profile.summaryKind).toBe("fallback");
        expect(profile.summaryModel).toBeNull();
        expect(refreshed?.properties).toMatchObject({
          billed_to: "reintersect",
          scope_kind: "member",
          subscription_fallback_reason: "unclassified",
          summary_kind: "fallback",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the member profile on OpenRouter when the member has no usable subscription model",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* modelsAnswer({ openRouter: MODEL_SUMMARY, subscription: MEMBER_SUMMARY });
        yield* db.agentMemoryScopeProfile.updateMany({
          where: { organizationId: REINTERSECT_ORG_ID, scopeKey: `member:${BRUNO_MEMBER_ID}` },
          data: { factsRevision: { increment: 1 } },
        });
        yield* refreshScopeProfile({ scope: MEMBER_SCOPE });

        const profile = yield* storedProfile(`member:${BRUNO_MEMBER_ID}`);
        const events = yield* posthog.getCapturedEvents;
        const refreshed = events.find(
          ({ event, properties }) =>
            event === "agent_memory_profile_refreshed" &&
            properties?.target_member_id === BRUNO_MEMBER_ID,
        );

        expect(subscriptionMocks.calls).toEqual([]);
        expect(textMocks.calls).toHaveLength(1);
        expect(profile.summary).toBe(MODEL_SUMMARY);
        expect(refreshed?.properties).toMatchObject({
          billed_to: "reintersect",
          model_provider: "OpenRouter",
          subscription_fallback_reason: "model_unavailable",
        });
      }).pipe(
        Effect.provide(
          makeUserModelCredentialsTestLayer({ models: [] }).pipe(Layer.provideMerge(testLayer)),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back to the deterministic list when the model fails",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* modelFails;
        yield* seedCircleProfile({
          factsRevision: 2,
          summarizedRevision: 0,
          summary: "",
          summaryKind: "fallback",
          teamId: FABIA_TEAM_ID,
        });
        yield* refreshScopeProfile({ scope: circleScope(FABIA_TEAM_ID) });

        const profile = yield* storedProfile(`circle:${FABIA_TEAM_ID}`);
        const events = yield* posthog.getCapturedEvents;
        const refreshed = events.find(
          ({ event, properties }) =>
            event === "agent_memory_profile_refreshed" &&
            properties?.target_circle_id === FABIA_TEAM_ID,
        );

        expect(subscriptionMocks.calls).toEqual([]);
        expect(textMocks.calls).toHaveLength(1);
        expect(profile.summaryKind).toBe("fallback");
        expect(profile.summary).toContain("circle: what's known so far");
        expect(profile.summary).toContain(CIRCLE_FACTS[1]);
        expect(profile.summaryModel).toBeNull();
        expect(refreshed?.properties).toMatchObject({
          billed_to: "reintersect",
          fact_count: CIRCLE_FACTS.length,
          scope_kind: "circle",
          summary_kind: "fallback",
        });
        expect(refreshed?.properties?.subscription_fallback_reason).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects a model summary that carries a secret shape",
    () =>
      Effect.gen(function* () {
        yield* modelAnswers(SECRET_SUMMARY);
        yield* seedCircleProfile({
          factsRevision: 2,
          summarizedRevision: 0,
          summary: "",
          summaryKind: "fallback",
          teamId: AUSTIN_TEAM_ID,
        });
        yield* refreshScopeProfile({ scope: circleScope(AUSTIN_TEAM_ID) });

        const profile = yield* storedProfile(`circle:${AUSTIN_TEAM_ID}`);

        expect(profile.summary).not.toContain("ghp_");
        expect(profile.summaryKind).toBe("fallback");
        expect(profile.summary).toContain("circle: what's known so far");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "upgrades a fallback summary to a model summary at the same revision",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* modelAnswers(MODEL_SUMMARY);
        yield* seedCircleProfile({
          factsRevision: 2,
          summarizedRevision: 2,
          summary: "The circle has a deterministic summary.",
          summaryKind: "fallback",
          teamId: FRENS_TEAM_ID,
        });
        yield* refreshScopeProfile({ scope: circleScope(FRENS_TEAM_ID) });

        const profile = yield* storedProfile(`circle:${FRENS_TEAM_ID}`);
        const events = yield* posthog.getCapturedEvents;
        const refreshed = events.find(
          ({ event, properties }) =>
            event === "agent_memory_profile_refreshed" &&
            properties?.target_circle_id === FRENS_TEAM_ID,
        );

        expect(subscriptionMocks.calls).toEqual([]);
        expect(textMocks.calls[0]?.reasoningEffort).toBe("minimal");
        expect(profile.summaryKind).toBe("model");
        expect(profile.summary).not.toBe("The circle has a deterministic summary.");
        expect(refreshed?.properties).toMatchObject({
          billed_to: "reintersect",
          model_provider: "OpenRouter",
          summary_kind: "model",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the stored summary when another run already summarized the revision",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* modelAnswers(MODEL_SUMMARY);
        yield* seedCircleProfile({
          factsRevision: 2,
          summarizedRevision: 2,
          summary: "The circle has a model summary.",
          summaryKind: "model",
          teamId: FRENS_TEAM_ID,
        });
        yield* refreshScopeProfile({ scope: circleScope(FRENS_TEAM_ID) });

        const profile = yield* storedProfile(`circle:${FRENS_TEAM_ID}`);
        const events = yield* posthog.getCapturedEvents;

        expect(profile.summary).toBe("The circle has a model summary.");
        expect(
          events.filter(
            ({ event, properties }) =>
              event === "agent_memory_profile_refreshed" &&
              properties?.target_circle_id === FRENS_TEAM_ID,
          ),
        ).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a repository the workspace can no longer read",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* modelAnswers(MODEL_SUMMARY);
        yield* Effect.sync(() => {
          repositoryAccess.found = false;
        });
        yield* db.agentMemoryScopeProfile.create({
          data: {
            id: "repository-profile",
            organizationId: REINTERSECT_ORG_ID,
            scopeKind: "repository",
            scopeKey: `repository:${REINTERSECT_REPOSITORY_ID}`,
            repositoryId: REINTERSECT_REPOSITORY_ID,
            repositoryFullName: "reintersect/reintersect",
            factsRevision: 1,
          },
        });
        yield* refreshScopeProfile({ scope: REPOSITORY_SCOPE });

        const profile = yield* storedProfile(`repository:${REINTERSECT_REPOSITORY_ID}`);

        expect(textMocks.calls).toEqual([]);
        expect(profile.summary).toBe("");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

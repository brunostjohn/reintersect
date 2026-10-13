import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { refreshWorkspaceKnowHow } from "#memory/consolidation/knowHow";

const ORGANIZATION_ID = "knowhow-organization";
const OWNER_MEMBER_ID = "knowhow-owner-member";
const OWNER_USER_ID = "knowhow-owner-user";
const NOW = new Date("2026-09-18T03:00:00.000Z");
const GENERATED_AT = new Date("2026-09-17T03:00:00.000Z");

const model = vi.hoisted(() => ({
  narrative: "",
  prompts: [] as string[],
  fails: false,
}));

vi.mock("#ai", async (importOriginal) => {
  const { Effect: EffectRuntime } = await import("effect");
  const actual = await importOriginal<typeof import("#ai")>();

  return {
    ...actual,
    generateText: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.suspend(() => {
        model.prompts.push(prompt);

        return model.fails
          ? EffectRuntime.fail(new actual.GenerateTextError({}))
          : EffectRuntime.succeed({ text: model.narrative });
      }),
  };
});

const store = {
  changed: true,
  written: [] as ReadonlyArray<{ knowHow: string; model: string; version: string }>,
  generatedAt: [] as ReadonlyArray<Date>,
};

const FACTS = [
  { text: "Bruno keeps the release checklist.", createdAt: new Date("2026-09-16T09:00:00.000Z") },
  { text: "The billing service deploys from the release branch.", createdAt: NOW },
];

const WORKSPACE_PROFILE = {
  scope: { kind: "workspace" as const, organizationId: ORGANIZATION_ID },
  displayName: "Reintersect",
  summary: "One product, one workspace.",
  summaryKind: "model" as const,
  knowHow: "The workspace ships from the release branch.",
  knowHowGeneratedAt: GENERATED_AT,
  knowHowModel: "openai/gpt-5.6-luna",
  knowHowVersion: "2026-09-18.1",
  factsRevision: 2,
  summarizedRevision: 2,
  updatedAt: NOW,
};

const AgentMemoryTestLayer = Layer.succeed(AgentMemory, {
  profile: { get: () => Effect.succeed([WORKSPACE_PROFILE]) },
  workspace: {
    knowHowChangedSince: () => Effect.succeed(store.changed),
    knowHowFacts: () => Effect.succeed(FACTS),
    putKnowHow: ({
      generatedAt,
      knowHow,
      model: modelId,
      version,
    }: {
      readonly generatedAt: Date;
      readonly knowHow: string;
      readonly model: string;
      readonly version: string;
    }) =>
      Effect.sync(() => {
        store.written = [...store.written, { knowHow, model: modelId, version }];
        store.generatedAt = [...store.generatedAt, generatedAt];
      }),
  },
} as never);

const PrismaTestLayer = Layer.succeed(PrismaService, {
  member: {
    findMany: vi.fn(() =>
      Effect.succeed([
        { slug: null, user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" } },
      ]),
    ),
    findFirst: vi.fn(() => Effect.succeed({ id: OWNER_MEMBER_ID, userId: OWNER_USER_ID })),
  },
} as never);

const testLayer = Layer.mergeAll(
  AgentMemoryTestLayer,
  AiObservabilityDisabled,
  AnalyticsTestLayer,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  PrismaTestLayer,
);

const reset = (options: {
  readonly changed: boolean;
  readonly fails?: boolean;
  readonly narrative: string;
}) =>
  Effect.sync(() => {
    store.changed = options.changed;
    store.written = [];
    store.generatedAt = [];
    model.narrative = options.narrative;
    model.prompts.length = 0;
    model.fails = options.fails === true;
  });

const capturedKnowHow = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.findLast(events, ({ event }) => event === "agent_memory_knowhow_refreshed").pipe(
    Option.getOrUndefined,
  );
});

describe("refreshWorkspaceKnowHow", () => {
  it.effect("writes the narrative the model returned and reports the run", () =>
    Effect.gen(function* () {
      yield* reset({
        changed: true,
        narrative: "The team deploys the billing service from the release branch.",
      });

      yield* refreshWorkspaceKnowHow({ now: NOW, organizationId: ORGANIZATION_ID });

      const captured = yield* capturedKnowHow;

      expect(store.written).toStrictEqual([
        {
          knowHow: "The team deploys the billing service from the release branch.",
          model: "openai/gpt-6-luna:floor",
          version: "2026-10-12.1",
        },
      ]);
      expect(store.generatedAt).toStrictEqual([NOW]);
      expect(captured?.distinctId).toBe(OWNER_USER_ID);
      expect(captured?.properties).toMatchObject({
        fact_count: 2,
        model_id: "openai/gpt-6-luna:floor",
        narrative_length: "The team deploys the billing service from the release branch.".length,
      });
      expect(captured?.properties?.rejected_reason).toBeUndefined();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("replaces every member name before the statements reach the model", () =>
    Effect.gen(function* () {
      yield* reset({ changed: true, narrative: "The team keeps the release checklist." });

      yield* refreshWorkspaceKnowHow({ now: NOW, organizationId: ORGANIZATION_ID });

      const [prompt] = model.prompts;

      expect(prompt).toContain('{"previous":');
      expect(prompt).toContain("a teammate keeps the release checklist.");
      expect(prompt).not.toContain("Bruno");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the previous narrative when the model names a member", () =>
    Effect.gen(function* () {
      yield* reset({ changed: true, narrative: "Bruno keeps the release checklist." });

      yield* refreshWorkspaceKnowHow({ now: NOW, organizationId: ORGANIZATION_ID });

      const captured = yield* capturedKnowHow;

      expect(store.written).toStrictEqual([]);
      expect(captured?.properties).toMatchObject({ rejected_reason: "member_name" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks the model nothing when no know-how source moved", () =>
    Effect.gen(function* () {
      yield* reset({ changed: false, narrative: "The team ships on Fridays." });

      yield* refreshWorkspaceKnowHow({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(model.prompts).toStrictEqual([]);
      expect(store.written).toStrictEqual([]);
      expect(yield* capturedKnowHow).toBeUndefined();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves the pass standing when the model call fails", () =>
    Effect.gen(function* () {
      yield* reset({ changed: true, fails: true, narrative: "" });

      yield* refreshWorkspaceKnowHow({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(store.written).toStrictEqual([]);
      expect(yield* capturedKnowHow).toBeUndefined();
    }).pipe(Effect.provide(testLayer)),
  );
});

import type { MemoryWrite } from "@reintersect/agent-memory";
import type { MemoryConsolidationGroup } from "@reintersect/agent-memory/prompts";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { consolidateOrganization } from "#memory/consolidation/run";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const ORGANIZATION_ID = "consolidation-organization";
const MEMBER_ID = "consolidation-member";
const USER_ID = "consolidation-user";
const SCOPE_KEY = `member:${MEMBER_ID}`;
const NOW = new Date("2026-09-17T22:45:00.000Z");
const LAST_PASS = new Date("2026-09-16T22:45:00.000Z");
const CANONICAL_ID = "consolidation-canonical";
const RETIRED_ID = "consolidation-retired";

const model = vi.hoisted(() => ({
  groups: [] as ReadonlyArray<MemoryConsolidationGroup>,
  result: {
    costUsd: 0,
    modelCalls: 0,
    stoppedByCap: false,
    verdicts: [] as ReadonlyArray<{
      groupId: string;
      verdict: "merge" | "keep";
      canonicalText: string | null;
      conflict: boolean;
    }>,
  },
}));

vi.mock("#memory/consolidation/verdict", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    consolidationVerdicts: ({ groups }: { readonly groups: ReadonlyArray<never> }) =>
      EffectRuntime.sync(() => {
        model.groups = groups;

        return model.result;
      }),
  };
});

const CANDIDATE_ROWS = [
  {
    aboutMemberId: MEMBER_ID,
    createdAt: new Date("2026-09-11T09:00:00.000Z"),
    id: "memory-newer",
    kind: "knowledge" as const,
    salience: "useful" as const,
    text: "The billing service runs on Railway today.",
    validUntil: new Date("2026-12-01T00:00:00.000Z"),
  },
  {
    aboutMemberId: MEMBER_ID,
    createdAt: new Date("2026-09-01T09:00:00.000Z"),
    id: "memory-older",
    kind: "knowledge" as const,
    salience: "detail" as const,
    text: "The billing service runs on Railway.",
    validUntil: null,
  },
];

const store = {
  consolidated: [] as ReadonlyArray<Date>,
  merges: [] as ReadonlyArray<{ canonical: MemoryWrite; supersedesIds: ReadonlyArray<string> }>,
  refreshes: [] as ReadonlyArray<string>,
  retiredScopes: [] as ReadonlyArray<string>,
  syncs: [] as ReadonlyArray<ReadonlyArray<string>>,
};

const resetRun = (options: {
  readonly changed: boolean;
  readonly verdicts: ReadonlyArray<{
    groupId: string;
    verdict: "merge" | "keep";
    canonicalText: string | null;
    conflict: boolean;
  }>;
}) =>
  Effect.sync(() => {
    store.consolidated = [];
    store.merges = [];
    store.refreshes = [];
    store.retiredScopes = [];
    store.syncs = [];
    model.groups = [];
    model.result = {
      costUsd: 0.4,
      modelCalls: 1,
      stoppedByCap: false,
      verdicts: options.verdicts,
    };
    changedMemories.value = options.changed;
  });

const changedMemories = { value: true };

const PrismaTestLayer = Layer.succeed(PrismaService, {
  agentMemory: {
    findMany: vi.fn((args: { readonly distinct?: ReadonlyArray<string> }) =>
      Effect.succeed(
        args.distinct?.[0] === "scopeKey" ? [{ scopeKey: SCOPE_KEY }] : CANDIDATE_ROWS,
      ),
    ),
  },
  member: {
    findFirst: vi.fn(() => Effect.succeed({ id: MEMBER_ID, userId: USER_ID })),
  },
} as never);

const AgentMemoryTestLayer = Layer.succeed(AgentMemory, {
  entities: { linkMembers: () => Effect.succeed({ linked: 0, memoryIds: [] }) },
  consolidate: {
    group: ({
      canonical,
      supersedesIds,
    }: {
      readonly canonical: MemoryWrite;
      readonly supersedesIds: ReadonlyArray<string>;
    }) =>
      Effect.sync(() => {
        store.merges = [...store.merges, { canonical, supersedesIds }];

        return { canonicalId: CANONICAL_ID, supersededIds: supersedesIds };
      }),
    retire: ({ scope }: { readonly scope: { readonly kind: string } }) =>
      Effect.sync(() => {
        store.retiredScopes = [...store.retiredScopes, scope.kind];

        return [RETIRED_ID];
      }),
  },
  workspace: {
    state: () => Effect.succeed(Option.some(LAST_PASS)),
    changedSince: () => Effect.succeed(changedMemories.value),
    markConsolidated: ({ at }: { readonly at: Date }) =>
      Effect.sync(() => {
        store.consolidated = [...store.consolidated, at];
      }),
  },
} as never);

const SchedulingTestLayer = Layer.mergeAll(
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleProfileRefresh: ({ scopeKey }) =>
      Effect.sync(() => {
        store.refreshes = [...store.refreshes, scopeKey];
      }),
  }),
  Layer.succeed(SearchSyncScheduler, {
    scheduleMemoriesSync: (memoryIds: ReadonlyArray<string>) =>
      Effect.sync(() => {
        store.syncs = [...store.syncs, memoryIds];
      }),
  } as never),
);

const testLayer = Layer.mergeAll(
  AgentMemoryTestLayer,
  AiObservabilityDisabled,
  AnalyticsTestLayer,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  PrismaTestLayer,
  SchedulingTestLayer,
);

const MERGE_VERDICT = {
  groupId: "g0",
  verdict: "merge" as const,
  canonicalText: "The billing service runs on Railway today.",
  conflict: false,
};

const KEEP_VERDICT = {
  groupId: "g0",
  verdict: "keep" as const,
  canonicalText: null,
  conflict: true,
};

const capturedConsolidation = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.findLast(events, ({ event }) => event === "agent_memory_consolidated").pipe(
    Option.getOrUndefined,
  );
});

describe("consolidateOrganization", () => {
  it.effect("merges a group the model agreed to merge", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [MERGE_VERDICT] });

      const result = yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });
      const [merge] = store.merges;

      expect(result.groups).toBe(1);
      expect(result.merged).toBe(1);
      expect(result.skippedReason).toBeNull();
      expect(merge?.supersedesIds).toStrictEqual(["memory-newer", "memory-older"]);
      expect(merge?.canonical).toMatchObject({
        aboutMemberId: MEMBER_ID,
        kind: "knowledge",
        recordedAt: NOW,
        text: MERGE_VERDICT.canonicalText,
        validUntil: new Date("2026-12-01T00:00:00.000Z"),
      });
      expect(merge?.canonical.scope).toStrictEqual({
        kind: "member",
        memberId: MEMBER_ID,
        organizationId: ORGANIZATION_ID,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("sends every candidate group to the model with its memories", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [MERGE_VERDICT] });
      yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(model.groups).toStrictEqual([
        {
          groupId: "g0",
          memories: [
            {
              id: "memory-newer",
              text: "The billing service runs on Railway today.",
              recordedOn: "2026-09-11",
            },
            {
              id: "memory-older",
              text: "The billing service runs on Railway.",
              recordedOn: "2026-09-01",
            },
          ],
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes nothing for a keep verdict and records the conflict", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [KEEP_VERDICT] });

      const result = yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(store.merges).toStrictEqual([]);
      expect(result.merged).toBe(0);
      expect(result.conflicts).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("syncs every touched memory, refreshes the scope and marks the pass", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [MERGE_VERDICT] });

      const result = yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(store.syncs).toStrictEqual([
        [],
        [CANONICAL_ID, "memory-newer", "memory-older", RETIRED_ID],
      ]);
      expect(store.refreshes).toStrictEqual([SCOPE_KEY]);
      expect(store.retiredScopes).toStrictEqual(["member"]);
      expect(store.consolidated).toStrictEqual([NOW]);
      expect(result.retired).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("promotes the canonical when the group repeats a recent fact", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [MERGE_VERDICT] });

      const result = yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(store.merges[0]?.canonical.salience).toBe("useful");
      expect(result.promoted).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing when no memory moved since the last pass", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: false, verdicts: [MERGE_VERDICT] });

      const result = yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      expect(result.skippedReason).toBe("unchanged");
      expect(result.groups).toBe(0);
      expect(store.merges).toStrictEqual([]);
      expect(store.consolidated).toStrictEqual([]);
      expect(model.groups).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures the pass for the workspace owner", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: true, verdicts: [MERGE_VERDICT] });
      yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      const captured = yield* capturedConsolidation;

      expect(captured?.properties).toMatchObject({
        conflicts: 0,
        cost_usd: 0.4,
        groups: 1,
        merged: 1,
        model_calls: 1,
        promoted: 0,
        retired: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures the skip reason for an idle workspace", () =>
    Effect.gen(function* () {
      yield* resetRun({ changed: false, verdicts: [] });
      yield* consolidateOrganization({ now: NOW, organizationId: ORGANIZATION_ID });

      const captured = yield* capturedConsolidation;

      expect(captured?.properties).toMatchObject({ skipped_reason: "unchanged", groups: 0 });
    }).pipe(Effect.provide(testLayer)),
  );
});

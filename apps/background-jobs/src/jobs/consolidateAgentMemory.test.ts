import type { MemoryWrite } from "@reintersect/agent-memory";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { consolidateAgentMemory } from "#jobs/consolidateAgentMemory";
import { MemorySchedulerLive } from "#memory/scheduler";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const FIRST_ORGANIZATION_ID = "consolidate-org-1";
const SECOND_ORGANIZATION_ID = "consolidate-org-2";
const MEMBER_ID = "consolidate-member";
const SCOPE_KEY = `member:${MEMBER_ID}`;
const CANONICAL_ID = "consolidate-canonical";

const flag = vi.hoisted(() => ({ disabled: [] as ReadonlyArray<string> }));

vi.mock("#memory/flag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    memoryEnabled: ({ organizationId }: { readonly organizationId: string }) =>
      EffectRuntime.succeed(!flag.disabled.includes(organizationId)),
    logMemoryOff: () => EffectRuntime.void,
  };
});

vi.mock("#memory/consolidation/verdict", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    consolidationVerdicts: ({
      groups,
    }: {
      readonly groups: ReadonlyArray<{ readonly groupId: string }>;
    }) =>
      EffectRuntime.succeed({
        costUsd: 0.2,
        modelCalls: groups.length === 0 ? 0 : 1,
        stoppedByCap: false,
        verdicts: groups.map(({ groupId }) => ({
          groupId,
          verdict: "merge" as const,
          canonicalText: "The billing service runs on Railway today.",
          conflict: false,
        })),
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
    validUntil: null,
  },
  {
    aboutMemberId: MEMBER_ID,
    createdAt: new Date("2026-09-01T09:00:00.000Z"),
    id: "memory-older",
    kind: "knowledge" as const,
    salience: "useful" as const,
    text: "The billing service runs on Railway.",
    validUntil: null,
  },
];

const run = {
  consolidated: [] as ReadonlyArray<string>,
  failing: [] as ReadonlyArray<string>,
  merges: [] as ReadonlyArray<MemoryWrite>,
};

const reset = (options: {
  readonly disabled?: ReadonlyArray<string>;
  readonly failing?: ReadonlyArray<string>;
}) =>
  Effect.sync(() => {
    run.consolidated = [];
    run.merges = [];
    run.failing = options.failing ?? [];
    flag.disabled = options.disabled ?? [];
  });

const memoryRows = (args: { readonly distinct?: ReadonlyArray<string> }) => {
  if (args.distinct?.[0] === "organizationId") {
    return [{ organizationId: FIRST_ORGANIZATION_ID }, { organizationId: SECOND_ORGANIZATION_ID }];
  }

  if (args.distinct?.[0] === "scopeKey") return [{ scopeKey: SCOPE_KEY }];

  return CANDIDATE_ROWS;
};

const PrismaTestLayer = Layer.succeed(PrismaService, {
  agentMemory: {
    findMany: vi.fn((args: { readonly distinct?: ReadonlyArray<string> }) =>
      Effect.succeed(memoryRows(args)),
    ),
  },
  member: {
    findFirst: vi.fn(() => Effect.succeed(null)),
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
        run.merges = [...run.merges, canonical];

        return { canonicalId: CANONICAL_ID, supersededIds: supersedesIds };
      }),
    retire: () => Effect.succeed([]),
  },
  workspace: {
    state: (organizationId: string) =>
      run.failing.includes(organizationId)
        ? Effect.fail({ _tag: "PrismaConnectionError" as const })
        : Effect.succeed(Option.none()),
    changedSince: () => Effect.succeed(true),
    markConsolidated: ({ organizationId }: { readonly organizationId: string }) =>
      Effect.sync(() => {
        run.consolidated = [...run.consolidated, organizationId];
      }),
  },
} as never);

const testLayer = Layer.mergeAll(
  AgentMemoryTestLayer,
  AiObservabilityDisabled,
  AnalyticsTestLayer,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  PrismaTestLayer,
  MemorySchedulerLive,
  SearchSyncSchedulerLive,
).pipe(Layer.provideMerge(BackgroundJobsTestLayer));

const scheduledIds = Effect.gen(function* () {
  const scheduled = yield* BackgroundJobsTest;

  const jobs = yield* scheduled.getScheduledJobs;

  return Array.map(jobs, ({ jobId }) => jobId);
});

describe("consolidateAgentMemory", () => {
  it.effect("consolidates every workspace that holds memories", () =>
    Effect.gen(function* () {
      yield* reset({});
      yield* consolidateAgentMemory({});

      expect(run.consolidated).toStrictEqual([FIRST_ORGANIZATION_ID, SECOND_ORGANIZATION_ID]);
      expect(run.merges).toHaveLength(2);
      expect(yield* scheduledIds).toStrictEqual([
        "sync-memory-to-meilisearch",
        "sync-memory-to-meilisearch",
        "sync-memory-to-meilisearch",
        "refresh-memory-profile",
        "sync-memory-to-meilisearch",
        "sync-memory-to-meilisearch",
        "sync-memory-to-meilisearch",
        "refresh-memory-profile",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a workspace that has memory turned off", () =>
    Effect.gen(function* () {
      yield* reset({ disabled: [SECOND_ORGANIZATION_ID] });
      yield* consolidateAgentMemory({});

      expect(run.consolidated).toStrictEqual([FIRST_ORGANIZATION_ID]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps scanning after a workspace fails", () =>
    Effect.gen(function* () {
      yield* reset({ failing: [FIRST_ORGANIZATION_ID] });
      yield* consolidateAgentMemory({});

      expect(run.consolidated).toStrictEqual([SECOND_ORGANIZATION_ID]);
    }).pipe(Effect.provide(testLayer)),
  );
});

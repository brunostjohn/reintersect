import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { RetractMemories } from "#jobs/retractMemories";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const ORGANIZATION_ID = "retract-org";
const RETRACTED_MEMORY_ID = "retract-memory-gone";
const SURVIVING_MEMORY_ID = "retract-memory-kept";

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: "retract-circle",
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: ORGANIZATION_ID,
  memberId: "retract-member",
};

interface MakeLayerOptions {
  readonly retracted: ReadonlyArray<string>;
  readonly touchedScopes?: ReadonlyArray<MemoryScope>;
}

const makeLayer = ({ retracted, touchedScopes = [] }: MakeLayerOptions) => {
  const retractMemories = vi.fn(() => Effect.succeed({ retracted, touchedScopes }));
  const scheduleMemoriesSync = vi.fn(() => Effect.void);
  const scheduleMemorySync = vi.fn(() => Effect.void);
  const scheduleProfileRefresh = vi.fn(() => Effect.void);

  return {
    layer: Layer.mergeAll(
      Layer.succeed(AgentMemory, { retractMemories } as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemoriesSync,
        scheduleMemorySync,
      } as never),
      Layer.succeed(MemoryScheduling, { ...memorySchedulingNoop, scheduleProfileRefresh }),
    ),
    retractMemories,
    scheduleMemoriesSync,
    scheduleMemorySync,
    scheduleProfileRefresh,
  };
};

describe("RetractMemories", () => {
  it("is registered under a stable id", () => {
    expect(RetractMemories.id).toBe("retract-memories");
  });

  it.effect("retracts the named memories and re-indexes each one", () => {
    const stubs = makeLayer({ retracted: [RETRACTED_MEMORY_ID] });

    return Effect.gen(function* () {
      yield* RetractMemories.run(
        {
          organizationId: ORGANIZATION_ID,
          memoryIds: [RETRACTED_MEMORY_ID, SURVIVING_MEMORY_ID],
        },
        Option.none(),
      );

      expect(stubs.retractMemories).toHaveBeenCalledWith({
        memoryIds: [RETRACTED_MEMORY_ID, SURVIVING_MEMORY_ID],
        organizationId: ORGANIZATION_ID,
      });
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledTimes(1);
      expect(stubs.scheduleMemoriesSync).toHaveBeenCalledWith([RETRACTED_MEMORY_ID]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("refreshes each touched scope's profile once, past the throttle", () => {
    const stubs = makeLayer({
      retracted: [RETRACTED_MEMORY_ID, SURVIVING_MEMORY_ID],
      touchedScopes: [CIRCLE_SCOPE, MEMBER_SCOPE, CIRCLE_SCOPE],
    });

    return Effect.gen(function* () {
      yield* RetractMemories.run(
        {
          organizationId: ORGANIZATION_ID,
          memoryIds: [RETRACTED_MEMORY_ID, SURVIVING_MEMORY_ID],
        },
        Option.none(),
      );

      expect(stubs.scheduleProfileRefresh.mock.calls).toStrictEqual([
        [
          {
            bypassThrottle: true,
            organizationId: ORGANIZATION_ID,
            scopeKey: "circle:retract-circle",
          },
        ],
        [
          {
            bypassThrottle: true,
            organizationId: ORGANIZATION_ID,
            scopeKey: "member:retract-member",
          },
        ],
      ]);
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("re-indexes and refreshes nothing when the store retracted nothing", () => {
    const stubs = makeLayer({ retracted: [] });

    return Effect.gen(function* () {
      yield* RetractMemories.run(
        { organizationId: ORGANIZATION_ID, memoryIds: [RETRACTED_MEMORY_ID] },
        Option.none(),
      );

      expect(stubs.scheduleMemoriesSync.mock.calls.flat(2)).toStrictEqual([]);
      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
      expect(stubs.scheduleProfileRefresh).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });
});

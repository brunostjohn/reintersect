import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { RetractMemories } from "#jobs/retractMemories";
import { SearchSyncScheduler } from "#services/searchSync";

const ORGANIZATION_ID = "retract-org";
const RETRACTED_MEMORY_ID = "retract-memory-gone";
const SURVIVING_MEMORY_ID = "retract-memory-kept";

const makeLayer = (retracted: ReadonlyArray<string>) => {
  const retractMemories = vi.fn(() => Effect.succeed({ retracted, touchedScopes: [] }));
  const scheduleMemorySync = vi.fn(() => Effect.void);

  return {
    layer: Layer.mergeAll(
      Layer.succeed(AgentMemory, { retractMemories } as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemorySync,
      } as never),
    ),
    retractMemories,
    scheduleMemorySync,
  };
};

describe("RetractMemories", () => {
  it("is registered under a stable id", () => {
    expect(RetractMemories.id).toBe("retract-memories");
  });

  it.effect("retracts the named memories and re-indexes each one", () => {
    const stubs = makeLayer([RETRACTED_MEMORY_ID]);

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
      expect(stubs.scheduleMemorySync).toHaveBeenCalledTimes(1);
      expect(stubs.scheduleMemorySync).toHaveBeenCalledWith(RETRACTED_MEMORY_ID);
    }).pipe(Effect.provide(stubs.layer));
  });

  it.effect("re-indexes nothing when the store retracted nothing", () => {
    const stubs = makeLayer([]);

    return Effect.gen(function* () {
      yield* RetractMemories.run(
        { organizationId: ORGANIZATION_ID, memoryIds: [RETRACTED_MEMORY_ID] },
        Option.none(),
      );

      expect(stubs.scheduleMemorySync).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stubs.layer));
  });
});

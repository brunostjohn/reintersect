import { describe, expect, it } from "vitest";
import { EMPTY_AGENT_TURN_MEMORY_RECORD, memoryReinforcements } from "./conversationContext";

const record = (overrides: Partial<typeof EMPTY_AGENT_TURN_MEMORY_RECORD>) => ({
  ...EMPTY_AGENT_TURN_MEMORY_RECORD,
  ...overrides,
});

describe("memoryReinforcements", () => {
  it("counts a fact once per turn under the highest precedence that claimed it", () => {
    expect(
      memoryReinforcements(
        record({
          injectedIds: ["memory-1", "memory-2"],
          searchedIds: ["memory-2", "memory-3"],
          rememberedIds: ["memory-1", "memory-3", "memory-4"],
        }),
      ),
    ).toStrictEqual([
      { reason: "injected", memoryIds: ["memory-1", "memory-2"] },
      { reason: "searched", memoryIds: ["memory-3"] },
      { reason: "remembered", memoryIds: ["memory-4"] },
    ]);
  });

  it("leaves out a reason that claimed nothing of its own", () => {
    expect(
      memoryReinforcements(
        record({ injectedIds: ["memory-1"], searchedIds: ["memory-1"], rememberedIds: [] }),
      ),
    ).toStrictEqual([{ reason: "injected", memoryIds: ["memory-1"] }]);
  });

  it("returns nothing for a turn that touched no memory", () => {
    expect(memoryReinforcements(EMPTY_AGENT_TURN_MEMORY_RECORD)).toStrictEqual([]);
  });

  it("caps each reason at the recorded id limit", () => {
    const [injected] = memoryReinforcements(
      record({ injectedIds: Array.from({ length: 140 }, (_, index) => `memory-${index}`) }),
    );

    expect(injected?.memoryIds).toHaveLength(100);
  });

  it("orders the reasons injected, searched, remembered", () => {
    expect(
      memoryReinforcements(
        record({
          injectedIds: ["memory-1"],
          searchedIds: ["memory-2"],
          rememberedIds: ["memory-3"],
        }),
      ).map(({ reason }) => reason),
    ).toStrictEqual(["injected", "searched", "remembered"]);
  });
});

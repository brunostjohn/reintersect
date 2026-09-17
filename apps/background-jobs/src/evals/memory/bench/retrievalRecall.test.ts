import type { MemoryBenchRetrievedMemory } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import { memoryBenchRetrievalRecall } from "#evals/memory/bench/retrievalRecall";

const memory = (
  sourceSessionIds: ReadonlyArray<string>,
  sourceTurnIds: ReadonlyArray<string>,
): MemoryBenchRetrievedMemory => ({
  kind: "fact",
  memoryId: `memory-${Array.from(sourceTurnIds).join("-")}`,
  sourceSessionIds,
  sourceTurnIds,
  text: "a remembered fact",
});

describe("memoryBenchRetrievalRecall", () => {
  it("returns null when the question carries no evidence", () => {
    expect(
      memoryBenchRetrievalRecall({
        evidence: { sessionIds: [], turnIds: [] },
        retrieved: [memory(["session-1"], ["session-1:1"])],
      }),
    ).toBeNull();
  });

  it("covers evidence turns from the union of the retrieved provenance", () => {
    expect(
      memoryBenchRetrievalRecall({
        evidence: { sessionIds: ["session-1"], turnIds: ["session-1:1", "session-2:7"] },
        retrieved: [memory(["session-1"], ["session-1:1"]), memory(["session-5"], ["session-5:2"])],
      }),
    ).toBe(0.5);
  });

  it("scores full coverage as one", () => {
    expect(
      memoryBenchRetrievalRecall({
        evidence: { sessionIds: [], turnIds: ["session-1:1", "session-2:7"] },
        retrieved: [memory(["session-1", "session-2"], ["session-1:1", "session-2:7"])],
      }),
    ).toBe(1);
  });

  it("falls back to session ids when the question has no turn ids", () => {
    expect(
      memoryBenchRetrievalRecall({
        evidence: { sessionIds: ["session-1", "session-2"], turnIds: [] },
        retrieved: [memory(["session-2"], ["session-2:3"])],
      }),
    ).toBe(0.5);
  });

  it("ignores retrieved memories with no provenance", () => {
    expect(
      memoryBenchRetrievalRecall({
        evidence: { sessionIds: ["session-1"], turnIds: [] },
        retrieved: [memory([], [])],
      }),
    ).toBe(0);
  });
});

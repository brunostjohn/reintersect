import { describe, expect, it } from "vitest";
import { kindLabel, MEMORY_KINDS, MEMORY_RECENCY_HALF_LIFE_DAYS } from "./kind";

describe("kindLabel", () => {
  it("spells the multi-word kind with a space", () => {
    expect(kindLabel("work_state")).toBe("work state");
  });

  it.each(MEMORY_KINDS)("labels %s without an underscore", (kind) => {
    expect(kindLabel(kind)).not.toContain("_");
  });
});

describe("MEMORY_RECENCY_HALF_LIFE_DAYS", () => {
  it.each(MEMORY_KINDS)("gives %s a positive half-life", (kind) => {
    expect(MEMORY_RECENCY_HALF_LIFE_DAYS[kind]).toBeGreaterThan(0);
  });

  it("decays working state fastest and decisions slowest", () => {
    const sorted = [...MEMORY_KINDS].sort(
      (left, right) => MEMORY_RECENCY_HALF_LIFE_DAYS[left] - MEMORY_RECENCY_HALF_LIFE_DAYS[right],
    );

    expect(sorted.at(0)).toBe("work_state");
    expect(sorted.at(-1)).toBe("decision");
  });
});

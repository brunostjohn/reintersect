import type { MemorySalience } from "#schema/salience";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { MAX_CORE_MEMORIES_PER_RUN } from "#schema/salience";
import { capCoreSalience, resolveSalience } from "./salience";

const PATH = ["memories", 0] as const;

const candidates = (salience: ReadonlyArray<MemorySalience>) =>
  Array.map(salience, (value, index) => ({ index, salience: value }));

describe("resolveSalience", () => {
  it.each(["core", "useful", "detail"] as const)("keeps the stated tier %s", (salience) => {
    expect(resolveSalience({ salience, path: PATH })).toStrictEqual({
      value: salience,
      issues: [],
    });
  });

  it("normalises a missing tier down to detail", () => {
    const resolved = resolveSalience({ salience: null, path: PATH });

    expect(resolved.value).toBe("detail");
    expect(resolved.issues).toStrictEqual([
      {
        code: "salience_unknown",
        severity: "normalisable",
        path: [...PATH, "salience"],
        message: "A memory is one of core, useful, detail",
      },
    ]);
  });
});

describe("capCoreSalience", () => {
  it("leaves a run inside the core allowance alone", () => {
    const capped = capCoreSalience(
      candidates(Array.makeBy(MAX_CORE_MEMORIES_PER_RUN, () => "core")),
    );

    expect(capped.demotions.size).toBe(0);
    expect(capped.issues).toStrictEqual([]);
  });

  it("demotes every core memory past the allowance in array order", () => {
    const capped = capCoreSalience(
      candidates([
        ...Array.makeBy(MAX_CORE_MEMORIES_PER_RUN, () => "core" as const),
        "detail",
        "core",
        "core",
      ]),
    );

    expect([...capped.demotions]).toStrictEqual([
      [MAX_CORE_MEMORIES_PER_RUN + 1, "useful"],
      [MAX_CORE_MEMORIES_PER_RUN + 2, "useful"],
    ]);
    expect(Array.map(capped.issues, (issue) => [issue.code, issue.path])).toStrictEqual([
      ["core_salience_cap", ["memories", MAX_CORE_MEMORIES_PER_RUN + 1, "salience"]],
      ["core_salience_cap", ["memories", MAX_CORE_MEMORIES_PER_RUN + 2, "salience"]],
    ]);
  });

  it("never demotes a memory that is not core", () => {
    const capped = capCoreSalience(
      candidates(Array.makeBy(MAX_CORE_MEMORIES_PER_RUN * 2, () => "useful")),
    );

    expect(capped.demotions.size).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { frontierGates } from "./gates.ts";
import { summarizeOutcomes } from "./score.ts";

const gatesFor = (corpus: "fixtures" | "interleave" | "irc") =>
  frontierGates({
    corpus,
    pooled: summarizeOutcomes([], { eligible: 0, hits: 0 }),
    ml: { _tag: "Unavailable", reason: "test" },
    violations: 0,
  }).map(({ gate }) => gate);

describe("frontierGates", () => {
  it("gates small-talk precision only on corpora whose gold has small talk", () => {
    expect(gatesFor("fixtures")).toContain("small-talk precision");
    expect(gatesFor("interleave")).toContain("small-talk precision");
    expect(gatesFor("irc")).not.toContain("small-talk precision");
    expect(gatesFor("irc")).toContain("irc EM-F1");
  });
});

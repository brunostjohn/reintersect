import { describe, expect, it } from "@effect/vitest";
import { newFacts } from "./styleGuard.ts";

const ORIGINAL = "The team will review the plan with Priya soon.";

describe("newFacts", () => {
  it("passes a rewrite that only changes the wording", () => {
    expect(
      newFacts({
        original: ORIGINAL,
        rewritten: "Priya and the team plan to look over it shortly.",
        allowed: "make it shorter",
      }),
    ).toStrictEqual([]);
  });

  it("catches a new date", () => {
    expect(
      newFacts({
        original: ORIGINAL,
        rewritten: "The team will review the plan with Priya on Friday.",
        allowed: "make it clearer",
      }),
    ).toStrictEqual(["friday"]);
  });

  it("catches new numbers and names", () => {
    expect(
      newFacts({
        original: ORIGINAL,
        rewritten: "The team will review the 3 plans with Priya and Marco soon.",
        allowed: "make it clearer",
      }),
    ).toStrictEqual(["3", "Marco"]);
  });

  it("allows a fact the request itself supplies", () => {
    expect(
      newFacts({
        original: ORIGINAL,
        rewritten: "The team will review the plan with Priya on Friday.",
        allowed: "say it happens on Friday",
      }),
    ).toStrictEqual([]);
  });
});

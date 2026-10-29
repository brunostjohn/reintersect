import { describe, expect, it } from "@effect/vitest";
import { CIRCLE_GATE, evidence, PAIR_GATE } from "#stories/write/testFixtures";
import { evidenceNeedsPrivacy } from "#stories/write/writerAccess";

describe("evidenceNeedsPrivacy", () => {
  it("keeps a pass that reads only ungated rows in the open", () => {
    expect(evidenceNeedsPrivacy([evidence("e1"), evidence("e2")])).toBe(false);
    expect(evidenceNeedsPrivacy([])).toBe(false);
  });

  it("makes a pass private once any row it reads is gated, whatever the gate", () => {
    expect(evidenceNeedsPrivacy([evidence("e1"), evidence("e2", { gate: PAIR_GATE })])).toBe(true);
    expect(evidenceNeedsPrivacy([evidence("e1", { gate: CIRCLE_GATE })])).toBe(true);
  });
});

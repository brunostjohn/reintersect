import type { StoryEvidenceEntry } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { memberStoryGate } from "@reintersect/effect/schema";
import { freshEvidenceCount, nothingNew } from "#stories/write/idle";
import {
  DEFAULT_EVIDENCE,
  evidence,
  evidenceMap,
  PAIR_GATE,
  passContext,
} from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";

const MEMBER_GATE = memberStoryGate("member_a");

const memberPass = (entries: ReadonlyArray<StoryEvidenceEntry>) =>
  passContext({
    pass: StoryPass.Gate({ gate: MEMBER_GATE }),
    covered: (gate) => gate === null || gate === MEMBER_GATE || gate === PAIR_GATE,
    evidence: evidenceMap(entries),
  });

describe("freshEvidenceCount", () => {
  it("counts every new entry on the audience pass", () => {
    expect(freshEvidenceCount(passContext({ evidence: evidenceMap(DEFAULT_EVIDENCE) }))).toBe(5);
  });

  it("counts only new entries at a gate pass's own gate", () => {
    const ctx = memberPass([
      evidence("e1", { gate: PAIR_GATE }),
      evidence("e2", { gate: MEMBER_GATE }),
      evidence("e3"),
      evidence("a1", { gate: MEMBER_GATE }),
    ]);

    expect(freshEvidenceCount(ctx)).toBe(1);
  });

  it("skips a member pass whose only news is the pair material it covers", () => {
    const ctx = memberPass([evidence("e1", { gate: PAIR_GATE }), evidence("e2")]);

    expect(
      nothingNew({ evidence: freshEvidenceCount(ctx), sources: 0, steers: 0, guidance: 0 }),
    ).toBe(true);
  });
});

import { describe, expect, it } from "@effect/vitest";
import { richnessInput, richnessPrompt, richnessScore } from "#evals/stories/write/richness";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import {
  DEFAULT_EVIDENCE,
  evidenceMap,
  insertMessageRun,
  passContext,
  QUOTABLE_EVIDENCE,
} from "#stories/write/testFixtures";
import { proseViolations } from "#voice/check";

const LABELS = {
  people: new Map([
    ["member_a", "Ana"],
    ["member_b", "Kai"],
  ]),
  gates: new Map(),
};

const ctx = passContext({ evidence: evidenceMap([...DEFAULT_EVIDENCE, ...QUOTABLE_EVIDENCE]) });

describe("richness judge input", () => {
  it("lists the writer's narration, then the messages a run quotes, and the quotable messages it could see", () => {
    const outcome = StoryWriterOutcome.Submitted({
      ops: [insertMessageRun("title")],
      drops: [],
      problems: [],
      summary: "Quoted the team.",
    });

    expect(richnessInput({ outcome, ctx, labels: LABELS })).toStrictEqual({
      written: [
        "The team settled on a Friday beta.",
        "[quoted message] Ana: We should ship the beta on Friday, QA is happy with it.",
        "[quoted message] Kai: Friday works for me if the icons are done.",
      ],
      quotable: [
        "Ana: We should ship the beta on Friday, QA is happy with it.",
        "Kai: Friday works for me if the icons are done.",
      ],
    });
  });

  it("scores narration and voices onto 0 to 1", () => {
    expect(richnessScore({ narration: 5, voices: 5, runs: "used", reason: "Good." })).toBe(1);
    expect(richnessScore({ narration: 1, voices: 1, runs: "missed", reason: "Flat." })).toBe(0);
    expect(richnessScore({ narration: 3, voices: 3, runs: "notNeeded", reason: "Fine." })).toBe(
      0.5,
    );
  });

  it("keeps the judge prompt free of dashes and stock phrasing", () => {
    const { instructions } = richnessPrompt({ written: [], quotable: [] });

    expect(/[–—]/.test(instructions)).toBe(false);
    expect(proseViolations(instructions, { emojiCap: 0 })).toStrictEqual([]);
  });
});

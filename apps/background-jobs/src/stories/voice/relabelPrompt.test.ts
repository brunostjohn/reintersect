import type { SpeakersRelabeledCause } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { CIRCLE_GATE, evidence, evidenceMap } from "#stories/write/testFixtures";
import { refreshCauseApplies, relabeledKeys, speakersRelabeledLines } from "./relabelPrompt.ts";

const RELABELED: SpeakersRelabeledCause = {
  _tag: "speakersRelabeled",
  sourceRef: { kind: "chatMessage", id: "comment_memo" },
  changes: [
    { before: { name: "Voice 1", probable: false }, after: { name: "Kai Ng", probable: false } },
  ],
};

const EVIDENCE = evidenceMap([
  evidence("e10", { provenance: { kind: "reply", ref: "comment_memo", quote: null } }),
  evidence("e2", { provenance: { kind: "chat_message", ref: "comment_memo", quote: null } }),
  evidence("a1", {
    gate: CIRCLE_GATE,
    provenance: { kind: "reply", ref: "comment_memo", quote: null },
  }),
  evidence("e3", { provenance: { kind: "reply", ref: "comment_other", quote: null } }),
]);

const audience = { evidence: EVIDENCE, covered: (gate: unknown) => gate === null };

describe("speakersRelabeledLines", () => {
  it("points at the covered lines from the relabeled source in key order", () => {
    expect(relabeledKeys(RELABELED, audience)).toStrictEqual(["e2", "e10"]);
    expect(speakersRelabeledLines(RELABELED, audience)).toStrictEqual([
      expect.stringMatching(/^Why this run: a refresh because voices were renamed in e2, e10\. /),
      "- The voice credited as Voice 1 is now Kai Ng.",
    ]);
  });

  it("says nothing to a pass that can't see the source", () => {
    const blind = { evidence: EVIDENCE, covered: () => false };

    expect(speakersRelabeledLines(RELABELED, blind)).toStrictEqual([]);
    expect(refreshCauseApplies(RELABELED, blind)).toBe(false);
    expect(refreshCauseApplies("staleNow", blind)).toBe(true);
  });
});

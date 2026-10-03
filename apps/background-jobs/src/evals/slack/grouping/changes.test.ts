import type { NormalizedProposal } from "@reintersect/slack-export/proposal";
import { describe, expect, it } from "@effect/vitest";
import { decisionChanges } from "#evals/slack/grouping/changes";

const BEFORE: NormalizedProposal = {
  groups: [
    { name: "Backend", emoji: "🛠️", channelIds: ["C1", "C2", "C3"], reason: "", isGeneral: false },
    { name: "Sales", emoji: "💼", channelIds: ["C4"], reason: "", isGeneral: false },
  ],
  folds: [],
  skipped: [{ channelId: "C5", reason: "archived" }],
};

describe("decisionChanges", () => {
  it("separates evidence skips the probe can explain from every other change", () => {
    const after: NormalizedProposal = {
      groups: [
        { name: "Backend", emoji: "🛠️", channelIds: ["C1"], reason: "", isGeneral: false },
        { name: "Sales", emoji: "💼", channelIds: ["C4", "C3"], reason: "", isGeneral: false },
      ],
      folds: [],
      skipped: [
        { channelId: "C2", reason: "inactive" },
        { channelId: "C5", reason: "botFeed" },
      ],
    };

    expect(decisionChanges(BEFORE, after)).toEqual({ changed: 3, nonEvidence: 1 });
    expect(decisionChanges(BEFORE, BEFORE)).toEqual({ changed: 0, nonEvidence: 0 });
  });
});

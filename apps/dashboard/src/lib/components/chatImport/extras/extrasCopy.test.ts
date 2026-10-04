import { describe, expect, it } from "vitest";
import { customEmojiDetail, keepsBackLines } from "./extrasCopy";

describe("keepsBackLines", () => {
  const privateLine =
    "Slack withholds private channels and DMs from exports on every plan below Business+. When your export has them, we bring them over.";
  const workflowsLine =
    "Slack keeps workflows, canvases, lists and edit history locked in. None of it comes out in an export.";

  it("states the huddle rule without a count and omits group DMs at zero", () => {
    expect(keepsBackLines({ huddleTranscriptCount: 0, groupDmCount: 0 })).toEqual([
      privateLine,
      "Slack never exports huddle recordings. We keep the transcripts that come with your export.",
      workflowsLine,
    ]);
  });

  it("folds the counts into the huddle line and adds group DMs", () => {
    expect(keepsBackLines({ huddleTranscriptCount: 1, groupDmCount: 1 })).toEqual([
      privateLine,
      "Slack never exports huddle recordings. We keep the 1 transcript that came with your export.",
      workflowsLine,
      "1 group DM stays in Slack. We bring one-to-one direct messages for now.",
    ]);
    expect(keepsBackLines({ huddleTranscriptCount: 12, groupDmCount: 4 })).toEqual([
      privateLine,
      "Slack never exports huddle recordings. We keep the 12 transcripts that came with your export.",
      workflowsLine,
      "4 group DMs stay in Slack. We bring one-to-one direct messages for now.",
    ]);
  });
});

describe("customEmojiDetail", () => {
  it("counts the emoji once the workspace was read", () => {
    expect(customEmojiDetail(1204)).toBe("Bring 1,204 custom emoji to your workspace picker");
  });

  it("stays general before the count is known", () => {
    expect(customEmojiDetail(0)).toBe("Bring your custom emoji to your workspace picker");
  });
});

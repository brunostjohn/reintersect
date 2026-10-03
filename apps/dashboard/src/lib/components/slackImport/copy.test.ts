import type { SlackImportRow } from "./types";
import { describe, expect, it } from "vitest";
import {
  customEmojiDetail,
  defaultAnnouncement,
  directMessagesLine,
  doneSummaryLine,
  emojiSkippedLine,
  importFailureDetail,
  keepsBackLines,
  stepHeading,
} from "./copy";

const summary = (counts: Partial<Parameters<typeof doneSummaryLine>[0]>) => ({
  messages: 0,
  conversations: 0,
  customEmoji: 0,
  dmMessages: 0,
  channelsFolded: 0,
  windowDays: 90,
  ...counts,
});

describe("doneSummaryLine", () => {
  it("keeps the circles sentence without custom emoji", () => {
    expect(doneSummaryLine(summary({ messages: 1204 }))).toBe(
      "1,204 messages are in your circles.",
    );
    expect(doneSummaryLine(summary({ messages: 50, conversations: 5 }))).toBe(
      "50 messages and 5 conversations are in your circles.",
    );
  });

  it("agrees with a single message", () => {
    expect(doneSummaryLine(summary({ messages: 1 }))).toBe("1 message is in your circles.");
  });

  it("names the workspace once custom emoji came over", () => {
    expect(doneSummaryLine(summary({ messages: 50, conversations: 5, customEmoji: 120 }))).toBe(
      "50 messages, 5 conversations and 120 custom emoji are in your workspace.",
    );
    expect(doneSummaryLine(summary({ messages: 1, customEmoji: 1 }))).toBe(
      "1 message and 1 custom emoji are in your workspace.",
    );
  });

  it("never counts zero and says when no messages came over", () => {
    expect(doneSummaryLine(summary({ customEmoji: 13 }))).toBe(
      "13 custom emoji are in your workspace. Your export had no messages from the last 90 days.",
    );
    expect(doneSummaryLine(summary({ customEmoji: 1 }))).toBe(
      "1 custom emoji is in your workspace. Your export had no messages from the last 90 days.",
    );
    expect(doneSummaryLine(summary({ windowDays: 30 }))).toBe(
      "Your export had no messages from the last 30 days. Your circles and people are still here.",
    );
  });
});

describe("folded channels", () => {
  it("follows the circles sentence with the folded count", () => {
    expect(doneSummaryLine(summary({ messages: 1204, conversations: 88, channelsFolded: 3 }))).toBe(
      "1,204 messages and 88 conversations are in your circles. 3 channels became single conversations.",
    );
    expect(doneSummaryLine(summary({ messages: 40, channelsFolded: 1 }))).toBe(
      "40 messages are in your circles. 1 channel became a single conversation.",
    );
  });

  it("counts folded channels as history", () => {
    expect(doneSummaryLine(summary({ customEmoji: 2, channelsFolded: 1 }))).toBe(
      "2 custom emoji are in your workspace. 1 channel became a single conversation.",
    );
    expect(doneSummaryLine(summary({ channelsFolded: 2 }))).toBe(
      "2 channels became single conversations.",
    );
  });
});

describe("direct messages", () => {
  it("leaves the no-messages line out when only direct messages came over", () => {
    expect(doneSummaryLine(summary({ dmMessages: 40 }))).toBe("");
    expect(doneSummaryLine(summary({ customEmoji: 2, dmMessages: 40 }))).toBe(
      "2 custom emoji are in your workspace.",
    );
  });

  it("counts messages and conversations", () => {
    expect(directMessagesLine({ dmMessages: 1204, dmConversations: 8 })).toBe(
      "1,204 direct messages in 8 conversations brought over.",
    );
    expect(directMessagesLine({ dmMessages: 1, dmConversations: 1 })).toBe(
      "1 direct message in 1 conversation brought over.",
    );
  });
});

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

describe("defaultAnnouncement", () => {
  it("points to the invite only when some went out", () => {
    expect(defaultAnnouncement({ invitedCount: 14, emailDomain: null })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Check your work email for your invite, or sign in with it at the link below.",
    );
    expect(defaultAnnouncement({ invitedCount: 0, emailDomain: null })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Sign in with your work email at the link below.",
    );
  });

  it("names the claimed domain people can sign in with", () => {
    expect(defaultAnnouncement({ invitedCount: 14, emailDomain: "acme.com" })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Check your work email for your invite, or sign in with your @acme.com email at the link below.",
    );
    expect(defaultAnnouncement({ invitedCount: 0, emailDomain: "acme.com" })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Sign in with your @acme.com email at the link below.",
    );
  });
});

describe("stepHeading", () => {
  const row = { slackTeamName: "Acme", personCount: 3 } as SlackImportRow;

  it("counts the people while someone still needs an invite", () => {
    expect(
      stepHeading({ step: "people", row, everyoneHere: false, reviewing: false }).description,
    ).toBe("3 people from Acme. Guests stay unchecked until you pick them.");
  });

  it("drops the guest hint once everyone is a member", () => {
    expect(
      stepHeading({ step: "people", row, everyoneHere: true, reviewing: false }).description,
    ).toBe("Everyone from Acme is already in this workspace.");
  });

  it("describes a step already done when the step is revisited", () => {
    expect(stepHeading({ step: "circles", row, everyoneHere: false, reviewing: true })).toEqual({
      title: "Choose your circles",
      description: "Your circles are set up. Change them any time in each circle's settings.",
    });
  });

  it("says the choices are saved while the circles are still being created", () => {
    expect(
      stepHeading({
        step: "circles",
        row: { ...row, circlesStatus: "running" },
        everyoneHere: false,
        reviewing: true,
      }).description,
    ).toBe("Your circle choices are saved.");
  });

  it("says you continue once the circles exist when creating them failed", () => {
    expect(
      stepHeading({
        step: "circles",
        row: { ...row, circlesStatus: "failed" },
        everyoneHere: false,
        reviewing: true,
      }).description,
    ).toBe("You can continue once your circles are created.");
  });

  it("keeps the export heading while reviewing", () => {
    expect(stepHeading({ step: "export", row, everyoneHere: false, reviewing: true }).title).toBe(
      "Now bring your message history",
    );
  });
});

describe("importFailureDetail", () => {
  it("says the choices are saved and a retry finishes the circles", () => {
    expect(importFailureDetail({ stage: "circles", messages: 0 })).toBe(
      "Your circle choices are saved. Try again to finish creating your circles.",
    );
  });

  it("reports what came over before a later stage stopped", () => {
    expect(importFailureDetail({ stage: "messages", messages: 320 })).toBe(
      "320 messages came over before it stopped. They stay in your circles.",
    );
    expect(importFailureDetail({ stage: "files", messages: 0 })).toBe(
      "Your circles and invites stay as they are.",
    );
  });
});

describe("emojiSkippedLine", () => {
  it("counts the emoji left behind", () => {
    expect(emojiSkippedLine(1)).toBe(
      "1 emoji stayed behind. They were already here or their images can't be used.",
    );
    expect(emojiSkippedLine(12)).toBe(
      "12 emoji stayed behind. They were already here or their images can't be used.",
    );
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

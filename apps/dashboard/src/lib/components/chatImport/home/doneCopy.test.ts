import type { DoneSummary } from "./doneCopy";
import { describe, expect, it } from "vitest";
import { directMessagesLine, doneSummaryLine, emojiSkippedLine, rememberingLine } from "./doneCopy";

const summary = (counts: Partial<DoneSummary>): DoneSummary => ({
  historySource: "export",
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

describe("rememberingLine", () => {
  it("says memory is still being read before a plan exists", () => {
    expect(rememberingLine({ done: 0, planned: 0 })).toBe(
      "Reintersect is still reading your history for memories…",
    );
  });

  it("counts the conversations read once memory is planned", () => {
    expect(rememberingLine({ done: 40, planned: 1180 })).toBe(
      "Reintersect is still reading your history for memories, 40 of 1,180 conversations so far…",
    );
    expect(rememberingLine({ done: 0, planned: 1 })).toBe(
      "Reintersect is still reading your history for memories, 0 of 1 conversation so far…",
    );
  });
});

import type { SlackImportRow } from "$lib/components/slackImport/types";
import { describe, expect, it } from "vitest";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/slackImport/story/slackStoryFixtures";
import { type HandoffSummaryOptions, handoffSummary } from "./handoffSummary";

const summary = (row: Partial<SlackImportRow>, options: Partial<HandoffSummaryOptions> = {}) =>
  handoffSummary({
    row: storyImportRow({ wizardStep: "export", optionsConfirmedAt: 1, ...row }),
    circles: 14,
    channels: 37,
    alreadyHere: 2,
    exportParts: row.exportParts ?? [],
    uploading: false,
    ...options,
  });

const lineFor = (lines: ReturnType<typeof handoffSummary>, key: string) =>
  lines.find((line) => line.key === key);

describe("handoffSummary", () => {
  it("marks finished setup done and the missing export as to do", () => {
    expect(summary({ announcedAt: 1, extrasStatus: "completed", bookmarksImported: 14 })).toEqual([
      { key: "circles", status: "done", text: "14 circles from 37 channels" },
      { key: "invites", status: "done", text: "14 invites · 2 already here" },
      { key: "announcement", status: "done", text: "Announcement sent in Slack" },
      { key: "bookmarks", status: "done", text: "14 bookmarks added" },
      { key: "history", status: "todo", text: "Message history: waiting for your export" },
    ]);
  });

  it("records decisions as skipped", () => {
    expect(
      summary({ invitedCount: 0, extrasStatus: "skipped" }, { circles: 0, alreadyHere: 0 }),
    ).toEqual([
      { key: "circles", status: "skipped", text: "No circles created" },
      { key: "invites", status: "skipped", text: "No invites sent" },
      { key: "announcement", status: "skipped", text: "No announcement" },
      { key: "extras", status: "skipped", text: "Bookmarks and emoji stayed in Slack" },
      { key: "history", status: "todo", text: "Message history: waiting for your export" },
    ]);
  });

  it("shows invites alone while people are still loading", () => {
    expect(lineFor(summary({}, { alreadyHere: null }), "invites")?.text).toBe("14 invites");
  });

  it("spins while extras are queued or running", () => {
    for (const extrasStatus of ["queued", "running"] as const) {
      expect(lineFor(summary({ extrasStatus }), "extras")).toEqual({
        key: "extras",
        status: "pending",
        text: "Bringing bookmarks and emoji over",
      });
    }
  });

  it("counts bookmarks and custom emoji once extras finish", () => {
    const lines = summary({
      extrasStatus: "completed",
      bookmarksImported: 1,
      customEmojiImported: 38,
    });

    expect(lineFor(lines, "bookmarks")?.text).toBe("1 bookmark added");
    expect(lineFor(lines, "customEmoji")?.text).toBe("38 custom emoji added");
    expect(lineFor(summary({ extrasStatus: "completed" }), "extras")).toEqual({
      key: "extras",
      status: "done",
      text: "No bookmarks or emoji to bring over",
    });
  });

  it("follows the export from upload to import", () => {
    expect(lineFor(summary({}, { uploading: true }), "history")).toEqual({
      key: "history",
      status: "pending",
      text: "Uploading your Slack export",
    });
    expect(
      lineFor(summary({ exportParts: [storyExportPart("part-1", "inspected")] }), "history")?.text,
    ).toBe("Reading your export");
    expect(lineFor(summary({ messagesStatus: "running" }), "history")?.text).toBe(
      "Adding your conversations",
    );
    expect(
      lineFor(summary({ exportParts: [storyExportPart("part-1", "reserved")] }), "history")?.status,
    ).toBe("todo");
  });

  it("counts the history once messages finish", () => {
    expect(
      lineFor(
        summary({ messagesStatus: "completed", messagesImported: 1204, conversationsPromoted: 8 }),
        "history",
      ),
    ).toEqual({ key: "history", status: "done", text: "1,204 messages in 8 conversations" });
    expect(
      lineFor(summary({ messagesStatus: "completed", messagesImported: 1 }), "history")?.text,
    ).toBe("1 message brought over");
    expect(lineFor(summary({ messagesStatus: "completed" }), "history")?.text).toBe(
      "No messages from the last 90 days",
    );
  });

  it("adds the channels that became single conversations", () => {
    const done = { messagesStatus: "completed", messagesImported: 1204 } as const;

    expect(
      lineFor(summary({ ...done, conversationsPromoted: 8, channelsFolded: 3 }), "history")?.text,
    ).toBe("1,204 messages in 8 conversations · 3 channels as single conversations");
    expect(lineFor(summary({ ...done, channelsFolded: 1 }), "history")?.text).toBe(
      "1,204 messages brought over · 1 channel as one conversation",
    );
    expect(lineFor(summary({ ...done, channelsFolded: 0 }), "history")?.text).toBe(
      "1,204 messages brought over",
    );
  });

  it("never asks an export import for its export", () => {
    const lines = summary({ source: "export", connectedAt: null, extrasStatus: "skipped" });

    expect(lineFor(lines, "history")).toEqual({
      key: "history",
      status: "pending",
      text: "Reading your export",
    });
    expect(lineFor(lines, "announcement")).toBeUndefined();
    expect(lineFor(lines, "extras")).toBeUndefined();
  });
});

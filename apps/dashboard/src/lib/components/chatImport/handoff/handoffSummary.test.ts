import type { ChatImportRow } from "$lib/components/chatImport/types";
import { describe, expect, it } from "vitest";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/chatImport/story/slackStoryFixtures";
import { type HandoffSummaryOptions, handoffSummary } from "./handoffSummary";

const summary = (row: Partial<ChatImportRow>, options: Partial<HandoffSummaryOptions> = {}) =>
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
      "Importing your messages",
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

const discordSummary = (row: Partial<ChatImportRow>) =>
  summary({ provider: "discord", sourceWorkspaceDomain: null, ...row });

const PROMOTED_GROUPS = storyImportRow().groups.map((group) => ({
  ...group,
  promotionCompletedAt: 1,
}));

describe("handoffSummary for a Discord server", () => {
  it("says Discord where the announcement and extras went", () => {
    const lines = discordSummary({ announcedAt: 1, extrasStatus: "skipped" });

    expect(lineFor(lines, "announcement")?.text).toBe("Announcement sent in Discord");
    expect(lineFor(lines, "extras")?.text).toBe("Emoji stayed in Discord");
  });

  it("counts the channels read while the bot crawls history", () => {
    expect(
      lineFor(
        discordSummary({
          messagesStatus: "running",
          historyChannelsDone: 12,
          historyChannelsTotal: 40,
        }),
        "history",
      ),
    ).toEqual({ key: "history", status: "pending", text: "Read 12 of 40 channels so far…" });
    expect(lineFor(discordSummary({ messagesStatus: "queued" }), "history")).toEqual({
      key: "history",
      status: "pending",
      text: "Starting on your messages…",
    });
  });

  it("keeps the history pending while threads become conversations", () => {
    expect(
      lineFor(discordSummary({ messagesStatus: "completed", threadsImported: 8 }), "history"),
    ).toEqual({
      key: "history",
      status: "pending",
      text: "Finishing your import… 8 threads are in the archive.",
    });
  });

  it("finishes the history once every circle is promoted", () => {
    expect(
      lineFor(
        discordSummary({
          messagesStatus: "completed",
          messagesImported: 1204,
          conversationsPromoted: 86,
          groups: PROMOTED_GROUPS,
        }),
        "history",
      ),
    ).toEqual({ key: "history", status: "done", text: "1,204 messages in 86 conversations" });
  });

  it("tracks files alongside the crawl", () => {
    expect(
      lineFor(
        discordSummary({ filesStatus: "running", filesDownloaded: 412, filesTotal: 1830 }),
        "files",
      ),
    ).toEqual({ key: "files", status: "pending", text: "412 of 1,830 files brought over" });
    expect(
      lineFor(discordSummary({ filesStatus: "completed", filesDownloaded: 1830 }), "files"),
    ).toEqual({ key: "files", status: "done", text: "1,830 files brought over" });
    expect(lineFor(discordSummary({ filesStatus: "idle" }), "files")).toBeUndefined();
  });

  it("reads a Discord archive like a Slack export", () => {
    const lines = discordSummary({ source: "export", connectedAt: null });

    expect(lineFor(lines, "announcement")).toBeUndefined();
    expect(lineFor(lines, "history")).toEqual({
      key: "history",
      status: "pending",
      text: "Reading your export",
    });
    expect(lineFor(lines, "files")).toBeUndefined();
  });
});

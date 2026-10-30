import type { ChatImportExportPartRow, ChatImportRow } from "$lib/components/chatImport/types";
import { describe, expect, it } from "vitest";
import {
  storyExportPart,
  storyImportRow,
} from "$lib/components/chatImport/story/slackStoryFixtures";
import { storyDiscordArchiveRow, storyDiscordImportRow } from "./discordImportFixtures";
import { etaLine, homeCardTitle, importStage, isTerminalView, showsHomeCard } from "./importStage";

const exportRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyImportRow({ wizardStep: "export", optionsConfirmedAt: 1, ...overrides });

const parts = (...statuses: ChatImportExportPartRow["status"][]) =>
  statuses.map((status, index) => storyExportPart(`part-${index}`, status));

const promotedGroups = (row: ChatImportRow) =>
  row.groups.map((group) => ({ ...group, promotionCompletedAt: 1 }));

describe("showsHomeCard", () => {
  it("shows an active import on the export step", () => {
    expect(showsHomeCard(exportRow())).toBe(true);
    expect(showsHomeCard(exportRow({ wizardStep: "done" }))).toBe(true);
  });

  it("hides missing, cancelled, dismissed and unfinished imports", () => {
    expect(showsHomeCard(null)).toBe(false);
    expect(showsHomeCard(undefined)).toBe(false);
    expect(showsHomeCard(exportRow({ status: "cancelled" }))).toBe(false);
    expect(showsHomeCard(exportRow({ dismissedAt: 1 }))).toBe(false);
    expect(showsHomeCard(exportRow({ wizardStep: "extras" }))).toBe(false);
  });
});

describe("importStage", () => {
  it("waits for an export when nothing is uploaded", () => {
    expect(importStage(exportRow())).toStrictEqual({ kind: "awaitingExport", provider: "slack" });
    expect(importStage(exportRow({ exportParts: parts("failed") }))).toStrictEqual({
      kind: "awaitingExport",
      provider: "slack",
    });
  });

  it("is uploading while a part is only reserved", () => {
    expect(importStage(exportRow({ exportParts: parts("reserved") }))).toStrictEqual({
      kind: "uploading",
      provider: "slack",
    });
  });

  it("stays on uploading while another part is still reserved", () => {
    expect(importStage(exportRow({ exportParts: parts("inspecting", "reserved") }))).toStrictEqual({
      kind: "uploading",
      provider: "slack",
    });
  });

  it("reads the export once every part is uploaded, counting only live parts", () => {
    expect(
      importStage(exportRow({ exportParts: parts("inspecting", "uploaded", "failed") })),
    ).toStrictEqual({ kind: "parsing", provider: "slack", parts: 2 });
  });

  it("ignores a stopped reservation that a later upload of the same file replaced", () => {
    const replaced = { ...storyExportPart("part-9", "reserved"), fileName: "a.zip" };
    const uploaded = { ...storyExportPart("part-10", "uploaded"), fileName: "a.zip" };

    expect(importStage(exportRow({ exportParts: [replaced, uploaded] }))).toStrictEqual({
      kind: "parsing",
      provider: "slack",
      parts: 2,
    });
  });

  it("imports while the messages track works or a part is importing", () => {
    const counts = { messagesImported: 1204, threadsImported: 88 };

    expect(
      importStage(
        exportRow({ ...counts, messagesStatus: "running", exportParts: parts("importing") }),
      ),
    ).toStrictEqual({ kind: "importing", provider: "slack", messages: 1204, threads: 88 });
    expect(importStage(exportRow({ ...counts, exportParts: parts("importing") }))).toStrictEqual({
      kind: "importing",
      provider: "slack",
      messages: 1204,
      threads: 88,
    });
  });

  it("promotes threads before showing file progress", () => {
    const row = exportRow({
      messagesStatus: "completed",
      filesStatus: "running",
      messagesImported: 10,
      threadsImported: 3,
    });

    expect(importStage(row)).toStrictEqual({
      kind: "promoting",
      provider: "slack",
      messages: 10,
      threads: 3,
    });
  });

  it("shows file progress once every circle is promoted", () => {
    const row = exportRow({
      messagesStatus: "completed",
      filesStatus: "running",
      filesDownloaded: 40,
      filesTotal: 500,
      filesEstimatedEndAt: 5000,
    });

    expect(importStage({ ...row, groups: promotedGroups(row) })).toStrictEqual({
      kind: "downloadingFiles",
      provider: "slack",
      downloaded: 40,
      total: 500,
      estimatedEndAt: 5000,
    });
  });

  it("stays on importing until the file track starts", () => {
    const row = exportRow({ messagesStatus: "completed", messagesImported: 7 });

    expect(importStage({ ...row, groups: promotedGroups(row) })).toStrictEqual({
      kind: "importing",
      provider: "slack",
      messages: 7,
      threads: 0,
    });
  });

  it("keeps finishing until the import is finalized, then is done", () => {
    const row = exportRow({
      messagesStatus: "completed",
      filesStatus: "skipped",
      messagesImported: 12,
      conversationsPromoted: 4,
      customEmojiImported: 120,
      customEmojiSkipped: 3,
      dmMessagesImported: 40,
      dmConversationsImported: 6,
    });
    const done = {
      kind: "done",
      provider: "slack",
      historySource: "export",
      messages: 12,
      conversations: 4,
      files: 0,
      customEmoji: 120,
      customEmojiSkipped: 3,
      dmMessages: 40,
      dmConversations: 6,
      channelsFolded: 0,
      memories: 0,
      remembering: null,
      windowDays: 90,
    };

    expect(importStage({ ...row, groups: promotedGroups(row) })).toStrictEqual({
      kind: "promoting",
      provider: "slack",
      messages: 12,
      threads: 0,
    });
    expect(importStage({ ...row, status: "completed" })).toStrictEqual(done);
  });

  it("finishes instead of waiting on memory once files settle", () => {
    const row = exportRow({
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "running",
      memoryUnitsDone: 40,
      memoryUnitsPlanned: 180,
      messagesImported: 12,
    });

    expect(importStage({ ...row, groups: promotedGroups(row) })).toStrictEqual({
      kind: "promoting",
      provider: "slack",
      messages: 12,
      threads: 0,
    });
    expect(
      importStage({
        ...row,
        groups: promotedGroups(row),
        status: "completed",
        memoryStatus: "completed",
        memoriesImported: 212,
      }),
    ).toMatchObject({ kind: "done", provider: "slack", historySource: "export", memories: 212 });
  });

  it("keeps reading for memories after the import is done", () => {
    const row = exportRow({
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "running",
      memoryUnitsDone: 40,
      memoryUnitsPlanned: 180,
      memoriesImported: 96,
    });

    expect(importStage(row)).toMatchObject({
      kind: "done",
      provider: "slack",
      memories: 96,
      remembering: { done: 40, planned: 180 },
    });
    expect(
      importStage({ ...row, memoryStatus: "queued", memoryUnitsDone: 0, memoryUnitsPlanned: 0 }),
    ).toMatchObject({ kind: "done", remembering: { done: 0, planned: 0 } });
  });

  it.each(["completed", "skipped", "failed", "idle"] as const)(
    "says nothing more about memory once it is %s",
    (memoryStatus) => {
      const row = exportRow({
        status: "completed",
        memoryStatus,
        memoryUnitsDone: 180,
        memoryUnitsPlanned: 180,
      });

      expect(importStage(row)).toMatchObject({ kind: "done", remembering: null });
    },
  );

  it("counts the channels that became single conversations", () => {
    const row = exportRow({ status: "completed", messagesImported: 640, channelsFolded: 3 });

    expect(importStage(row)).toMatchObject({
      kind: "done",
      provider: "slack",
      historySource: "export",
      messages: 640,
      channelsFolded: 3,
    });
  });

  it("reports the failed stage and code", () => {
    const row = exportRow({
      status: "failed",
      failedStage: "files",
      failureCode: "authRevoked",
      messagesImported: 30,
    });

    expect(importStage(row)).toStrictEqual({
      kind: "failed",
      provider: "slack",
      stage: "files",
      code: "authRevoked",
      messages: 30,
    });
  });
});

describe("circle creation failures", () => {
  it("keeps the card on a handed-off import so it can retry the circles in place", () => {
    const row = exportRow({
      status: "failed",
      failedStage: "circles",
      failureCode: "internal",
      circlesStatus: "failed",
    });

    expect(showsHomeCard(row)).toBe(true);
    expect(importStage(row)).toStrictEqual({
      kind: "failed",
      provider: "slack",
      stage: "circles",
      code: "internal",
      messages: 0,
    });
  });

  it("leaves an import still in setup to the wizard, which returns to circles", () => {
    expect(
      showsHomeCard(
        exportRow({
          wizardStep: "people",
          status: "failed",
          failedStage: "circles",
          circlesStatus: "failed",
        }),
      ),
    ).toBe(false);
  });
});

describe("homeCardTitle", () => {
  it("maps every view to the copy titles", () => {
    expect(homeCardTitle({ kind: "parsing", provider: "slack", parts: 1 })).toBe(
      "Reading your export",
    );
    expect(homeCardTitle({ kind: "promoting", provider: "slack", messages: 1, threads: 1 })).toBe(
      "Importing your messages",
    );
    expect(
      homeCardTitle({
        kind: "downloadingFiles",
        provider: "slack",
        downloaded: 0,
        total: 1,
        estimatedEndAt: null,
      }),
    ).toBe("Bringing files over");
  });

  it("does not claim history when nothing came over", () => {
    const empty = {
      kind: "done",
      provider: "slack",
      historySource: "export",
      messages: 0,
      conversations: 0,
      files: 0,
      customEmoji: 0,
      customEmojiSkipped: 0,
      dmMessages: 0,
      dmConversations: 0,
      channelsFolded: 0,
      memories: 0,
      remembering: null,
      windowDays: 90,
    } as const;

    expect(homeCardTitle(empty)).toBe("Your Slack import finished");
    expect(homeCardTitle({ ...empty, customEmoji: 13 })).toBe("Your Slack import finished");
    expect(homeCardTitle({ ...empty, messages: 1 })).toBe("Your Slack history is here");
    expect(homeCardTitle({ ...empty, dmMessages: 3, dmConversations: 1 })).toBe(
      "Your Slack history is here",
    );
    expect(homeCardTitle({ ...empty, channelsFolded: 2 })).toBe("Your Slack history is here");
  });

  it("treats done and failed as terminal", () => {
    expect(
      isTerminalView({
        kind: "done",
        provider: "slack",
        historySource: "export",
        messages: 0,
        conversations: 0,
        files: 0,
        customEmoji: 0,
        customEmojiSkipped: 0,
        dmMessages: 0,
        dmConversations: 0,
        channelsFolded: 0,
        memories: 0,
        remembering: null,
        windowDays: 90,
      }),
    ).toBe(true);
    expect(isTerminalView({ kind: "uploading", provider: "slack" })).toBe(false);
  });
});

const discordRow = (overrides: Partial<ChatImportRow> = {}) =>
  storyDiscordImportRow({ wizardStep: "export", optionsConfirmedAt: 1, ...overrides });

describe("importStage for a Discord server", () => {
  it("reads history from the server instead of waiting for an export", () => {
    expect(importStage(discordRow())).toStrictEqual({
      kind: "readingHistory",
      provider: "discord",
      done: 0,
      total: 0,
      messages: 0,
    });
    expect(
      importStage(
        discordRow({
          messagesStatus: "running",
          historyChannelsDone: 12,
          historyChannelsTotal: 40,
          messagesImported: 640,
        }),
      ),
    ).toStrictEqual({
      kind: "readingHistory",
      provider: "discord",
      done: 12,
      total: 40,
      messages: 640,
    });
  });

  it("downloads files, then promotes, then is done while memory keeps going", () => {
    const crawled = discordRow({
      messagesStatus: "completed",
      filesStatus: "running",
      filesDownloaded: 40,
      filesTotal: 500,
      messagesImported: 640,
      threadsImported: 12,
    });
    const promoted = { groups: promotedGroups(crawled) };

    expect(importStage(crawled)).toMatchObject({ kind: "downloadingFiles", downloaded: 40 });
    expect(importStage({ ...crawled, filesStatus: "completed" })).toMatchObject({
      kind: "promoting",
      threads: 12,
    });
    expect(
      importStage({ ...crawled, ...promoted, filesStatus: "completed", memoryStatus: "running" }),
    ).toMatchObject({ kind: "promoting", threads: 12 });
    expect(
      importStage({
        ...crawled,
        ...promoted,
        filesStatus: "completed",
        status: "completed",
        memoryStatus: "running",
        memoryUnitsDone: 3,
        memoryUnitsPlanned: 20,
      }),
    ).toMatchObject({
      kind: "done",
      provider: "discord",
      historySource: "server",
      remembering: { done: 3, planned: 20 },
    });
  });

  it("treats a Discord archive like an export", () => {
    expect(
      importStage(
        storyDiscordArchiveRow({ wizardStep: "export", exportParts: parts("inspecting") }),
      ),
    ).toStrictEqual({ kind: "parsing", provider: "discord", parts: 1 });
    expect(
      importStage(storyDiscordArchiveRow({ wizardStep: "export", exportParts: parts("reserved") })),
    ).toStrictEqual({ kind: "uploading", provider: "discord" });
  });

  it("reports the bot leaving the server", () => {
    expect(
      importStage(
        discordRow({ status: "failed", failedStage: "messages", failureCode: "botRemoved" }),
      ),
    ).toStrictEqual({
      kind: "failed",
      provider: "discord",
      stage: "messages",
      code: "botRemoved",
      messages: 0,
    });
  });

  it("names Discord in the titles", () => {
    expect(homeCardTitle(importStage(discordRow()))).toBe("Reading your Discord history");
    expect(
      homeCardTitle(importStage(discordRow({ status: "completed", messagesImported: 3 }))),
    ).toBe("Your Discord history is here");
    expect(homeCardTitle(importStage(discordRow({ status: "completed" })))).toBe(
      "Your Discord import finished",
    );
  });
});

describe("etaLine", () => {
  const NOW = 1_000_000;

  it("says nothing without a future estimate", () => {
    expect(etaLine(null, NOW)).toBeNull();
    expect(etaLine(NOW, NOW)).toBeNull();
  });

  it("rounds up to minutes under an hour", () => {
    expect(etaLine(NOW + 30_000, NOW)).toBe("About 1 minute left");
    expect(etaLine(NOW + 42 * 60_000, NOW)).toBe("About 42 minutes left");
  });

  it("rounds to hours beyond an hour", () => {
    expect(etaLine(NOW + 70 * 60_000, NOW)).toBe("About 1 hour left");
    expect(etaLine(NOW + 5.6 * 60 * 60_000, NOW)).toBe("About 6 hours left");
  });
});

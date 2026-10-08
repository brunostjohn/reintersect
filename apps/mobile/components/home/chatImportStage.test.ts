/// <reference types="jest" />

import type { ChatImportRow } from "./chatImportStage";
import { chatImportWorkingView, describeChatImport } from "./chatImportStage";

const row = (overrides: Partial<ChatImportRow>) =>
  ({
    provider: "slack",
    source: "export",
    status: "active",
    dismissedAt: null,
    wizardStep: "export",
    messagesStatus: "idle",
    filesStatus: "idle",
    memoryStatus: "idle",
    messagesImported: 0,
    threadsImported: 0,
    filesDownloaded: 0,
    filesTotal: 0,
    filesEstimatedEndAt: null,
    memoryUnitsDone: 0,
    memoryUnitsPlanned: 0,
    historyChannelsDone: 0,
    historyChannelsTotal: 0,
    exportParts: [],
    groups: [],
    ...overrides,
  }) as unknown as ChatImportRow;

describe("chatImportWorkingView", () => {
  it("shows nothing until an export is being read", () => {
    expect(chatImportWorkingView(row({}))).toBeNull();
    expect(chatImportWorkingView(row({ wizardStep: "circles" }))).toBeNull();
    expect(chatImportWorkingView(undefined)).toBeNull();
  });

  it("counts messages while a Slack export imports", () => {
    const view = chatImportWorkingView(
      row({ messagesStatus: "running", messagesImported: 640, threadsImported: 41 }),
    );

    expect(view).toEqual({ kind: "importing", messages: 640, threads: 41, provider: "slack" });
    expect(view && describeChatImport(view, 0).title).toBe("Adding your conversations");
  });

  it("reads Discord history channel by channel when the bot crawls the server", () => {
    const view = chatImportWorkingView(
      row({
        provider: "discord",
        source: "oauth",
        messagesStatus: "running",
        historyChannelsDone: 3,
        historyChannelsTotal: 12,
        messagesImported: 90,
      }),
    );

    expect(view).toEqual({
      kind: "readingHistory",
      done: 3,
      total: 12,
      messages: 90,
      provider: "discord",
    });
    const description = view && describeChatImport(view, 0);
    expect(description?.title).toBe("Reading your Discord history");
    expect(description?.progress?.value).toBe(0.25);
    expect(description?.archived).toBe("90 messages are in your archive.");
  });

  it("moves to promotion once a crawl has its messages and circles are pending", () => {
    const view = chatImportWorkingView(
      row({
        provider: "discord",
        source: "oauth",
        messagesStatus: "completed",
        filesStatus: "completed",
        memoryStatus: "running",
        messagesImported: 12,
        groups: [
          { confirmed: true, teamId: "team-1", promotionCompletedAt: null },
        ] as unknown as ChatImportRow["groups"],
      }),
    );

    expect(view?.kind).toBe("promoting");
  });
});

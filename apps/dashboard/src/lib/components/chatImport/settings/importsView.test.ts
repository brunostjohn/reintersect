import { describe, expect, it } from "vitest";
import {
  storyDiscordRow,
  storyHistoryRow,
  storyLatestRow,
  storyPastRow,
} from "./importsStoryFixtures";
import {
  archiveCircles,
  importCounts,
  importMeta,
  importName,
  latestImportMode,
  latestImportView,
  pastImports,
} from "./importsView";

describe("latestImportMode", () => {
  it("starts a fresh import when there is none or the last one was cancelled", () => {
    expect(latestImportMode(null)).toBe("start");
    expect(latestImportMode(storyLatestRow({ status: "cancelled" }))).toBe("start");
  });

  it("continues setup, shows progress, or starts over by status and step", () => {
    expect(latestImportMode(storyLatestRow({ wizardStep: "people" }))).toBe("continue");
    expect(latestImportMode(storyLatestRow({ wizardStep: "export" }))).toBe("progress");
    expect(latestImportMode(storyLatestRow({ status: "failed", wizardStep: "export" }))).toBe(
      "startOver",
    );
    expect(latestImportMode(storyLatestRow({ status: "completed", wizardStep: "done" }))).toBe(
      "startOver",
    );
  });
});

describe("latestImportView", () => {
  it("names the wizard step while setup is unfinished", () => {
    expect(latestImportView(storyLatestRow({ wizardStep: "circles" }))).toStrictEqual({
      kind: "setup",
      step: "circles",
    });
  });

  it("reuses the import stage once the history is coming over", () => {
    const view = latestImportView(
      storyLatestRow({ wizardStep: "export", messagesStatus: "running", messagesImported: 12 }),
    );

    expect(view).toStrictEqual({
      kind: "stage",
      view: { kind: "importing", provider: "slack", messages: 12, threads: 0 },
    });
  });

  it("marks a cancelled import", () => {
    expect(latestImportView(storyLatestRow({ status: "cancelled" }))).toStrictEqual({
      kind: "cancelled",
    });
  });
});

describe("importCounts", () => {
  it("lists only the counts that came over", () => {
    const counts = importCounts(
      storyLatestRow({ invitedCount: 0, messagesImported: 1200, avatarsImported: 4 }),
    );

    expect(counts.map(({ id }) => id)).toStrictEqual(["circles", "messages", "avatars"]);
    expect(counts.map(({ label }) => label)).toStrictEqual([
      "3 circles",
      "1,200 messages",
      "4 profile pictures",
    ]);
  });

  it("counts the memories kept from the import", () => {
    const counts = importCounts(
      storyLatestRow({ invitedCount: 0, messagesImported: 1200, memoriesImported: 1 }),
    );

    expect(counts.map(({ label }) => label)).toStrictEqual([
      "3 circles",
      "1,200 messages",
      "1 memory",
    ]);
  });
});

describe("archiveCircles", () => {
  it("links each circle once across imports", () => {
    const latest = storyHistoryRow(storyLatestRow());
    const circles = archiveCircles([latest, { ...latest, id: "import-older" }]);

    expect(circles.map(({ slug }) => slug)).toStrictEqual(["general", "engineering", "design"]);
  });

  it("keeps a circle once per provider and links it to that provider's archive", () => {
    const slack = storyHistoryRow(storyLatestRow());
    const discord = storyHistoryRow(storyDiscordRow());
    const circles = archiveCircles([discord, slack]);

    expect(circles.map(({ key }) => key)).toStrictEqual([
      "discord:team-group-general",
      "discord:team-group-eng",
      "discord:team-group-design",
      "slack:team-group-general",
      "slack:team-group-eng",
      "slack:team-group-design",
    ]);
  });
});

describe("importName and importMeta", () => {
  it("names a Discord import by its server and how it connected", () => {
    const createdAt = new Date(2026, 7, 13).getTime();

    expect(importName(storyDiscordRow({ sourceWorkspaceName: null }))).toBe("Discord server");
    expect(importMeta(storyDiscordRow({ createdAt }))).toBe(
      "Connected to Discord · Started 13\u00a0Aug\u00a02026",
    );
    expect(importMeta(storyDiscordRow({ createdAt, source: "export" }))).toBe(
      "Export upload · Started 13\u00a0Aug\u00a02026",
    );
  });
});

describe("pastImports", () => {
  it("skips the latest import and counts messages only when some came over", () => {
    const latest = storyHistoryRow(storyLatestRow());
    const createdAt = new Date(2026, 7, 13).getTime();
    const past = pastImports(
      [
        latest,
        storyPastRow("import-done", { createdAt, status: "completed", messagesImported: 3 }),
        storyPastRow("import-cancelled", { createdAt, status: "cancelled", source: "export" }),
      ],
      latest.id,
    );

    expect(past).toStrictEqual([
      {
        id: "import-done",
        provider: "slack",
        name: "Acme",
        meta: "Connected to Slack · Started 13\u00a0Aug\u00a02026",
        status: "Finished",
        messages: "3 messages",
      },
      {
        id: "import-cancelled",
        provider: "slack",
        name: "Acme",
        meta: "Export upload · Started 13\u00a0Aug\u00a02026",
        status: "Cancelled",
        messages: null,
      },
    ]);
  });
});

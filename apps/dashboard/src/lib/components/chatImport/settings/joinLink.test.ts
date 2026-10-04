import { describe, expect, it } from "vitest";
import {
  STORY_DISCORD_PEOPLE,
  STORY_JOIN_TOKEN,
  storyDiscordRow,
  storyHistoryRow,
  storyLatestRow,
} from "./importsStoryFixtures";
import { joinLinkView, waitingPeople } from "./joinLink";
import { archivesCopy, providerScope, startImportCopy } from "./providerCopy";

const ORIGIN = "https://app.reintersect.com";

describe("joinLinkView", () => {
  it("builds the join link of the newest Discord import that has one", () => {
    const rows = [
      storyHistoryRow(storyLatestRow()),
      storyHistoryRow(storyDiscordRow({ status: "completed", joinedCount: 12 })),
    ];

    expect(joinLinkView(rows, ORIGIN)).toStrictEqual({
      importId: "import-discord",
      serverName: "Northwind Builders",
      url: `${ORIGIN}/auth/join/${STORY_JOIN_TOKEN}`,
      displayUrl: `app.reintersect.com/auth/join/${STORY_JOIN_TOKEN}`,
      joinedCount: 12,
      disabledAt: null,
    });
  });

  it("carries the time the link was turned off", () => {
    const row = storyHistoryRow(storyDiscordRow({ joinLinkDisabledAt: 1000 }));

    expect(joinLinkView([row], ORIGIN)?.disabledAt).toBe(1000);
  });

  it("has no link before people are picked or once the import was cancelled", () => {
    const unpicked = storyHistoryRow(storyDiscordRow({ joinToken: null }));
    const cancelled = storyHistoryRow(storyDiscordRow({ status: "cancelled" }));

    expect(joinLinkView([unpicked], ORIGIN)).toBeNull();
    expect(joinLinkView([cancelled], ORIGIN)).toBeNull();
    expect(joinLinkView([storyHistoryRow(storyLatestRow())], ORIGIN)).toBeNull();
  });
});

describe("waitingPeople", () => {
  it("offers only people who are not allowed yet and not already here", () => {
    expect(waitingPeople(STORY_DISCORD_PEOPLE).map(({ id }) => id)).toStrictEqual([
      "ada",
      "bram",
      "cleo",
      "dev",
      "eli",
      "fern",
    ]);
  });
});

describe("provider copy", () => {
  it("scopes copy to the providers that are switched on", () => {
    expect(providerScope(["slack"])).toBe("slack");
    expect(providerScope(["discord"])).toBe("discord");
    expect(providerScope(["slack", "discord"])).toBe("both");
  });

  it("keeps the Slack wording when Slack is the only provider", () => {
    expect(startImportCopy(["slack"])).toStrictEqual({
      heading: "Slack",
      title: "Import from Slack",
      description: "Bring circles, people and message history from Slack.",
    });
    expect(archivesCopy(["slack"]).title).toBe("Slack archives");
  });

  it("names both providers when both are available", () => {
    expect(startImportCopy(["slack", "discord"]).title).toBe("Import from Slack or Discord");
    expect(archivesCopy(["discord", "slack"]).title).toBe("Archives");
    expect(archivesCopy(["discord"]).description).toBe(
      "Open the messages each circle brought over from Discord.",
    );
  });
});

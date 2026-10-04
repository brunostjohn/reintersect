import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { storyDiscordImportRow } from "$lib/components/chatImport/discord/story/discordConnectStoryFixtures";
import { discordStepHeading } from "./discordStepHeading";

describe("discordStepHeading", () => {
  it("describes the bot while connecting a server", () => {
    expect(
      discordStepHeading({ step: "connect", row: null, source: "oauth", reviewing: false })
        .description,
    ).toBe(m.chat_import_discord_connect_description());
  });

  it("describes the upload while connecting from an export", () => {
    expect(
      discordStepHeading({ step: "connect", row: null, source: "export", reviewing: false })
        .description,
    ).toBe(m.chat_import_discord_connect_description_export());
  });

  it("drops the join link from the people review once the link is off", () => {
    const row = storyDiscordImportRow({ joinLinkDisabledAt: 1 });

    expect(
      discordStepHeading({ step: "people", row, source: "oauth", reviewing: true }).description,
    ).toBe(m.chat_import_discord_people_review_description_link_off());
  });
});

import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  channelOfPermalink,
  defaultDiscordAnnouncement,
  defaultDiscordChannel,
} from "./discordAnnouncement";
import { STORY_DISCORD_CHANNELS, STORY_DISCORD_PERMALINK } from "./discordAnnounceStoryFixtures";

describe("defaultDiscordAnnouncement", () => {
  it("names the workspace the server moves to", () => {
    expect(defaultDiscordAnnouncement("Acme")).toBe(
      "Hi everyone, we're moving from Discord to Reintersect. From now on we'll talk in Acme, and our channels are already set up there as circles. Join with your Discord account using the button below.",
    );
  });

  it("reads naturally without a workspace name", () => {
    const unnamed = defaultDiscordAnnouncement("  ");

    expect(unnamed).toBe(defaultDiscordAnnouncement(null));
    expect(unnamed).toContain("From now on we'll talk there");
    expect(unnamed).not.toContain("—");
  });
});

describe("defaultDiscordChannel", () => {
  it("prefers the server's general channel", () => {
    const reversed = [...STORY_DISCORD_CHANNELS].reverse();

    expect(Option.map(defaultDiscordChannel(reversed), (channel) => channel.id)).toEqual(
      Option.some("general"),
    );
  });

  it("falls back to the first channel", () => {
    const [, ...rest] = STORY_DISCORD_CHANNELS;

    expect(Option.map(defaultDiscordChannel(rest), (channel) => channel.id)).toEqual(
      Option.some("announcements"),
    );
  });

  it("has nothing to pick from an empty server", () => {
    expect(defaultDiscordChannel([])).toEqual(Option.none());
  });
});

describe("channelOfPermalink", () => {
  it("finds the channel the posted message lives in", () => {
    expect(
      Option.map(
        channelOfPermalink(STORY_DISCORD_CHANNELS, STORY_DISCORD_PERMALINK),
        (channel) => channel.id,
      ),
    ).toEqual(Option.some("general"));
  });

  it.each([null, "not a url", "https://discord.com/channels/1100/9999/1300"])(
    "finds nothing for %s",
    (permalink) => {
      expect(channelOfPermalink(STORY_DISCORD_CHANNELS, permalink)).toEqual(Option.none());
    },
  );
});

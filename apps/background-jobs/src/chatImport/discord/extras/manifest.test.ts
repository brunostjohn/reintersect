import { describe, expect, it } from "@effect/vitest";
import { discordManifestEmoji } from "#chatImport/discord/extras/manifest";

describe("discordManifestEmoji", () => {
  it("normalises Discord emoji names the way Slack names are normalised", () => {
    expect(
      discordManifestEmoji({
        ok_hand: "https://cdn.discordapp.com/emojis/1.png",
        "Party Parrot!": "https://cdn.discordapp.com/emojis/2.gif",
        a: "https://cdn.discordapp.com/emojis/3.png",
        SuperLongEmojiNameThatGoesOnAndOn1: "https://cdn.discordapp.com/emojis/4.png",
        "--Weird--Name--": "https://cdn.discordapp.com/emojis/5.png",
      }),
    ).toEqual({
      emoji: [
        {
          sourceName: "--Weird--Name--",
          name: "weird-name",
          url: "https://cdn.discordapp.com/emojis/5.png",
        },
        {
          sourceName: "Party Parrot!",
          name: "party-parrot",
          url: "https://cdn.discordapp.com/emojis/2.gif",
        },
        {
          sourceName: "SuperLongEmojiNameThatGoesOnAndOn1",
          name: "superlongemojinamethatgoesonando",
          url: "https://cdn.discordapp.com/emojis/4.png",
        },
        { sourceName: "ok_hand", name: "ok_hand", url: "https://cdn.discordapp.com/emojis/1.png" },
      ],
      skipped: ["invalidName"],
    });
  });

  it("keeps an empty manifest empty", () => {
    expect(discordManifestEmoji({})).toEqual({ emoji: [], skipped: [] });
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { discordEmojiUrl, discordGuildIconUrl, discordUserAvatarUrl } from "./cdn";

const CDN_BASE_URL = "https://cdn.discordapp.com";

describe("Discord CDN URLs", () => {
  it("builds a static guild icon, even for an animated hash", () => {
    expect(
      discordGuildIconUrl({ cdnBaseUrl: CDN_BASE_URL, guildId: "G1", icon: Option.some("a_9f2c") }),
    ).toEqual(Option.some("https://cdn.discordapp.com/icons/G1/a_9f2c.png?size=256"));
    expect(
      discordGuildIconUrl({ cdnBaseUrl: CDN_BASE_URL, guildId: "G1", icon: Option.none() }),
    ).toEqual(Option.none());
  });

  it("uses the custom avatar when the user has one", () => {
    expect(
      discordUserAvatarUrl({
        cdnBaseUrl: CDN_BASE_URL,
        userId: "80351110224678912",
        avatar: Option.some("8342729096ea3675442027381ff50dfe"),
      }),
    ).toBe(
      "https://cdn.discordapp.com/avatars/80351110224678912/8342729096ea3675442027381ff50dfe.png?size=256",
    );
  });

  it("falls back to the default avatar picked from the user id", () => {
    expect(
      discordUserAvatarUrl({
        cdnBaseUrl: CDN_BASE_URL,
        userId: "80351110224678912",
        avatar: Option.none(),
      }),
    ).toBe("https://cdn.discordapp.com/embed/avatars/5.png");
    expect(
      discordUserAvatarUrl({
        cdnBaseUrl: CDN_BASE_URL,
        userId: "175928847299117063",
        avatar: Option.none(),
      }),
    ).toBe("https://cdn.discordapp.com/embed/avatars/2.png");
    expect(
      discordUserAvatarUrl({ cdnBaseUrl: CDN_BASE_URL, userId: "ghost", avatar: Option.none() }),
    ).toBe("https://cdn.discordapp.com/embed/avatars/0.png");
  });

  it("requests animated emoji as GIF and static emoji as PNG", () => {
    expect(
      discordEmojiUrl({ cdnBaseUrl: CDN_BASE_URL, id: "41771983429993937", animated: true }),
    ).toBe("https://cdn.discordapp.com/emojis/41771983429993937.gif");
    expect(
      discordEmojiUrl({ cdnBaseUrl: CDN_BASE_URL, id: "41771983429993937", animated: false }),
    ).toBe("https://cdn.discordapp.com/emojis/41771983429993937.png");
  });

  it("builds every URL on the configured CDN base", () => {
    expect(
      discordEmojiUrl({ cdnBaseUrl: "http://127.0.0.1:4010/cdn", id: "E1", animated: false }),
    ).toBe("http://127.0.0.1:4010/cdn/emojis/E1.png");
  });
});

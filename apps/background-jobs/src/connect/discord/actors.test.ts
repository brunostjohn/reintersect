import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { discordProfile } from "#connect/discord/actors";

const CDN = "https://cdn.discordapp.com";
const GUILD_ID = "1100000000000000001";
const USER_ID = "1200000000000000001";

const author = {
  userId: USER_ID,
  username: "grace",
  globalName: Option.some("Grace Hopper"),
  avatar: Option.some("user-hash"),
  member: Option.some({ nick: Option.some("Amazing Grace"), avatar: Option.some("guild-hash") }),
};

describe("discordProfile", () => {
  it("prefers the server nickname and the server avatar", () => {
    expect(discordProfile({ cdnBaseUrl: CDN, guildId: GUILD_ID, author })).toEqual({
      displayName: "Amazing Grace",
      avatarUrl: `${CDN}/guilds/${GUILD_ID}/users/${USER_ID}/avatars/guild-hash.png?size=256`,
    });
  });

  it("falls back to the global name and the user avatar", () => {
    const profile = discordProfile({
      cdnBaseUrl: CDN,
      guildId: GUILD_ID,
      author: { ...author, member: Option.some({ nick: Option.none(), avatar: Option.none() }) },
    });

    expect(profile.displayName).toBe("Grace Hopper");
    expect(profile.avatarUrl).toContain(`/avatars/${USER_ID}/user-hash.png`);
  });

  it("falls back to the username and the default avatar without a guild profile", () => {
    const profile = discordProfile({
      cdnBaseUrl: CDN,
      guildId: GUILD_ID,
      author: {
        ...author,
        globalName: Option.some(""),
        avatar: Option.none(),
        member: Option.none(),
      },
    });

    expect(profile.displayName).toBe("grace");
    expect(profile.avatarUrl).toContain(`${CDN}/embed/avatars/`);
  });
});

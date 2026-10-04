import { describe, expect, it } from "@effect/vitest";
import { discordMessageUrl } from "./links";

describe("discordMessageUrl", () => {
  it("links to a message in its guild channel", () => {
    expect(discordMessageUrl({ guildId: "G1", channelId: "C1", messageId: "M1" })).toBe(
      "https://discord.com/channels/G1/C1/M1",
    );
  });
});

import { describe, expect, it } from "vitest";
import { clipToUnits, discordThreadName, discordUsername } from "#connect/discord/names";

describe("discordUsername", () => {
  it.each([
    ["Ada Lovelace", "Ada Lovelace"],
    ["Ada Lovelace · Acme", "Ada Lovelace · Acme"],
    ["Discord Dan", "Dan"],
    ["clyde", "Reintersect member"],
    ["DisClydecord Fan", "Fan"],
    ["Dis:cord Fan", "Fan"],
    ["@here #general `code` a:b", "here general code ab"],
    ["  Grace\n\tHopper  ", "Grace Hopper"],
    ["", "Reintersect member"],
    ["@#:`", "Reintersect member"],
  ])("sanitises %j to %j", (name, expected) => {
    expect(discordUsername(name)).toBe(expected);
  });

  it("keeps at most 80 characters and never splits an emoji", () => {
    const long = `${"a".repeat(79)}😀tail`;

    expect(discordUsername(long)).toBe("a".repeat(79));
    expect(discordUsername("b".repeat(100))).toHaveLength(80);
  });
});

describe("discordThreadName", () => {
  it("uses the single-line title and falls back when it is blank", () => {
    expect(discordThreadName("  Launch\nplan  ")).toBe("Launch plan");
    expect(discordThreadName("   ")).toBe("Conversation from Reintersect");
  });

  it("clips long titles to 100 characters with an ellipsis", () => {
    const name = discordThreadName("word ".repeat(40));

    expect(name).toHaveLength(100);
    expect(name.endsWith("…")).toBe(true);
  });
});

describe("clipToUnits", () => {
  it("cuts at a code point boundary", () => {
    expect(clipToUnits("ab😀", 3)).toBe("ab");
    expect(clipToUnits("ab😀", 4)).toBe("ab😀");
    expect(clipToUnits("abc", 0)).toBe("");
  });
});

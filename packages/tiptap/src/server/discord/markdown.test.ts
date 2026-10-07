import { describe, expect, it } from "@effect/vitest";
import { discordLink, escapeDiscordMarkdown } from "./index.ts";

describe("escapeDiscordMarkdown", () => {
  it("escapes inline markdown, line markers and pings but leaves links readable", () => {
    expect(
      escapeDiscordMarkdown(
        "# Launch\n- *now* at https://example.com/a_b\n1. @here <@123456789012345678>",
      ),
    ).toBe(
      "\\# Launch\n\\- \\*now\\* at https://example.com/a_b\n1\\. @\u200bhere \\<@123456789012345678>",
    );
  });
});

describe("discordLink", () => {
  it("masks a link with an escaped label and suppresses its preview", () => {
    expect(discordLink("https://app.test/v?a=1", "Q3 [draft] plan")).toBe(
      "[Q3 \\[draft\\] plan](<https://app.test/v?a=1>)",
    );
  });

  it("shows the bare address when the label is the address", () => {
    expect(discordLink("https://app.test/v", "https://app.test/v")).toBe("<https://app.test/v>");
  });

  it("falls back to the escaped label for an address Discord would refuse", () => {
    expect(discordLink("javascript:alert(1)", "*click*")).toBe("\\*click\\*");
  });
});

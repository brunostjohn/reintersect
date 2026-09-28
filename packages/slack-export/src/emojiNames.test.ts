import { describe, expect, it } from "@effect/vitest";
import { FastCheck, Option } from "effect";
import { normalizeSlackEmojiName, resolveSlackEmojiManifest } from "./emojiNames.ts";

describe("normalizeSlackEmojiName", () => {
  it.each([
    ["partyparrot", "partyparrot"],
    ["Party_Parrot", "party_parrot"],
    ["ship-it", "ship-it"],
    ["ship.it", "ship-it"],
    ["ship..it!!", "ship-it"],
    ["--ship it--", "ship-it"],
    ["café", "caf"],
    ["a".repeat(40), "a".repeat(32)],
  ])("normalises %s", (name, expected) => {
    expect(normalizeSlackEmojiName(name)).toEqual(Option.some(expected));
  });

  it.each(["", "a", "+1", "!", "--", "é"])("rejects %j", (name) => {
    expect(Option.isNone(normalizeSlackEmojiName(name))).toBe(true);
  });

  it.prop(
    "always yields a valid custom emoji name",
    [FastCheck.string({ maxLength: 60, unit: "binary" })],
    ([name]) => {
      Option.match(normalizeSlackEmojiName(name), {
        onNone: () => undefined,
        onSome: (normalized) => {
          expect(normalized).toMatch(/^[a-z0-9_-]{2,32}$/);
          expect(normalized).not.toMatch(/--/);
          expect(normalized.startsWith("-")).toBe(false);
        },
      });
    },
  );
});

describe("resolveSlackEmojiManifest", () => {
  it("resolves images and alias chains and skips what cannot be imported", () => {
    const resolved = resolveSlackEmojiManifest({
      partyparrot: "https://emoji.slack-edge.com/T1/partyparrot/abc.gif",
      parrot_alias: "alias:partyparrot",
      parrot_chain: "alias:parrot_alias",
      thumbsup_alias: "alias:thumbsup",
      tone_alias: "alias:+1::skin-tone-2",
      ghost_alias: "alias:deleted_emoji",
      loop_a: "alias:loop_b",
      loop_b: "alias:loop_a",
      self_loop: "alias:self_loop",
      "!": "https://emoji.slack-edge.com/T1/bang/abc.png",
      "Ship.It": "https://emoji.slack-edge.com/T1/shipit/abc.png",
    });

    expect(resolved.emoji).toEqual([
      {
        slackName: "Ship.It",
        name: "ship-it",
        url: "https://emoji.slack-edge.com/T1/shipit/abc.png",
      },
      {
        slackName: "parrot_alias",
        name: "parrot_alias",
        url: "https://emoji.slack-edge.com/T1/partyparrot/abc.gif",
      },
      {
        slackName: "parrot_chain",
        name: "parrot_chain",
        url: "https://emoji.slack-edge.com/T1/partyparrot/abc.gif",
      },
      {
        slackName: "partyparrot",
        name: "partyparrot",
        url: "https://emoji.slack-edge.com/T1/partyparrot/abc.gif",
      },
    ]);
    expect(resolved.skipped).toEqual([
      { slackName: "!", reason: "invalidName" },
      { slackName: "ghost_alias", reason: "aliasUnresolved" },
      { slackName: "loop_a", reason: "aliasUnresolved" },
      { slackName: "loop_b", reason: "aliasUnresolved" },
      { slackName: "self_loop", reason: "aliasUnresolved" },
      { slackName: "thumbsup_alias", reason: "aliasOfStandard" },
      { slackName: "tone_alias", reason: "aliasOfStandard" },
    ]);
  });

  it("ignores object prototype names", () => {
    expect(resolveSlackEmojiManifest({ ctor_alias: "alias:constructor" }).skipped).toEqual([
      { slackName: "ctor_alias", reason: "aliasUnresolved" },
    ]);
  });

  it("returns nothing for an empty manifest", () => {
    expect(resolveSlackEmojiManifest({})).toEqual({ emoji: [], skipped: [] });
  });
});

import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { reactionKeyFor } from "./reactionKey";

const usable = [{ id: "emoji_parrot", name: "party_parrot", aliases: ["parrot"] }];

describe("reactionKeyFor", () => {
  it("keeps a single unicode emoji as its own key", () => {
    expect(reactionKeyFor({ usable, input: " 🙏 " })).toEqual(Option.some("🙏"));
    expect(reactionKeyFor({ usable, input: "👍🏽" })).toEqual(Option.some("👍🏽"));
  });

  it("stores a standard emoji in its emoji presentation", () => {
    expect(reactionKeyFor({ usable, input: "\u2764" })).toEqual(Option.some("\u2764\uFE0F"));
    expect(reactionKeyFor({ usable, input: "\u2764\uFE0F" })).toEqual(Option.some("\u2764\uFE0F"));
    expect(reactionKeyFor({ usable, input: ":heart:" })).toEqual(Option.some("\u2764\uFE0F"));
  });

  it("resolves a usable custom emoji by name or alias", () => {
    expect(reactionKeyFor({ usable, input: ":party_parrot:" })).toEqual(
      Option.some("custom:emoji_parrot"),
    );
    expect(reactionKeyFor({ usable, input: "Parrot" })).toEqual(Option.some("custom:emoji_parrot"));
  });

  it("resolves a standard shortcode to its character", () => {
    expect(reactionKeyFor({ usable, input: ":tada:" })).toEqual(Option.some("🎉"));
  });

  it("refuses unknown names and plain text", () => {
    expect(reactionKeyFor({ usable, input: ":not_a_real_emoji:" })).toEqual(Option.none());
    expect(reactionKeyFor({ usable, input: "thanks" })).toEqual(Option.none());
    expect(reactionKeyFor({ usable, input: "🙏 thanks" })).toEqual(Option.none());
  });
});

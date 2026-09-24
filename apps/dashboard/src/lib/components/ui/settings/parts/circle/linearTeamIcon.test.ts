import Rocket from "@lucide/svelte/icons/rocket";
import { describe, expect, it } from "vitest";
import { resolveLinearTeamGlyph } from "./linearTeamIcon";

describe("resolveLinearTeamGlyph", () => {
  it("maps a Linear icon name to its Lucide component", () => {
    expect(resolveLinearTeamGlyph({ icon: "Rocket", key: "PLT" })).toStrictEqual({
      kind: "icon",
      component: Rocket,
    });
  });

  it("matches an icon name whatever its case or padding", () => {
    expect(resolveLinearTeamGlyph({ icon: "  rOcKeT ", key: "PLT" })).toStrictEqual({
      kind: "icon",
      component: Rocket,
    });
  });

  it("keeps a literal emoji as the glyph", () => {
    expect(resolveLinearTeamGlyph({ icon: "🛰️", key: "PLT" })).toStrictEqual({
      kind: "emoji",
      emoji: "🛰️",
    });
  });

  it("resolves a shortcode through the emoji data", () => {
    expect(resolveLinearTeamGlyph({ icon: ":rocket:", key: "PLT" })).toStrictEqual({
      kind: "emoji",
      emoji: "🚀",
    });
  });

  it("falls back to the first two key characters for an unknown name", () => {
    expect(resolveLinearTeamGlyph({ icon: "Astrolabe", key: "plt" })).toStrictEqual({
      kind: "initials",
      text: "PL",
    });
  });

  it("falls back to the key initials when the team has no icon", () => {
    expect(resolveLinearTeamGlyph({ icon: null, key: "DES" })).toStrictEqual({
      kind: "initials",
      text: "DE",
    });
  });
});

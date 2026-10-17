/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CustomEmojiRowInput } from "./customEmojiSections";
import { buildCustomEmojiSections, offeredCustomEmoji } from "./customEmojiSections";

jest.mock("@/lib/apolloCdn", () => ({
  entityImageUri: ({ image }: { image?: string | null }) => image ?? undefined,
  LARGE_EMOJI_RUNG: 128,
}));

const row = (id: string, teamId: string | null, deletedAt: number | null = null) =>
  ({
    id,
    name: id,
    teamId,
    deletedAt,
    image: `emoji/${id}.png`,
    imageTransformedAt: 1,
    aliases: [{ name: `${id}_alias` }],
  }) satisfies CustomEmojiRowInput;

const circles = [
  { id: "zeta", name: "Zeta", slug: "zeta", emoji: "🦓" },
  { id: "alpha", name: "alpha", slug: "alpha", emoji: null },
  { id: "design", name: "Design", slug: "design", emoji: "🎨" },
];

const workspace = { id: "org", name: "Acme", logoUri: "logo.png" };

describe("offeredCustomEmoji", () => {
  it("offers live workspace emoji and emoji from circles the viewer belongs to", () => {
    const offered = offeredCustomEmoji({
      rows: [
        row("party", null),
        row("gone", null, 5),
        row("zebra", "zeta"),
        row("secret", "elsewhere"),
      ],
      circles,
    });

    expect(offered.map((item) => item.id)).toEqual(["party", "zebra"]);
    expect(offered[0]).toEqual({
      id: "party",
      name: "party",
      aliases: ["party_alias"],
      teamId: null,
      uri: "emoji/party.png",
    });
  });
});

describe("buildCustomEmojiSections", () => {
  const offered = offeredCustomEmoji({
    rows: [row("party", null), row("zebra", "zeta"), row("brush", "design"), row("a1", "alpha")],
    circles,
  });

  it("puts the current circle first, then the workspace, then other circles by name", () => {
    const sections = buildCustomEmojiSections({
      offered,
      circles,
      workspace,
      currentTeamId: "design",
    });

    expect(sections.map((section) => section.id)).toEqual([
      "circle:design",
      "workspace",
      "circle:alpha",
      "circle:zeta",
    ]);
    expect(sections[1]?.icon).toEqual({ kind: "logo", id: "org", name: "Acme", uri: "logo.png" });
    expect(sections[2]?.icon).toEqual({ kind: "emoji", glyph: "⭕" });
    expect(sections[0]?.source).toEqual({ kind: "circle", slug: "design" });
  });

  it("keeps the workspace section when it has no emoji and drops empty circle sections", () => {
    const sections = buildCustomEmojiSections({
      offered: offered.filter((item) => item.teamId === "zeta"),
      circles,
      workspace,
      currentTeamId: null,
    });

    expect(sections.map((section) => [section.id, section.items.length])).toEqual([
      ["workspace", 0],
      ["circle:zeta", 1],
    ]);
  });
});

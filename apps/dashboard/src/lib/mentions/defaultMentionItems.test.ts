import { describe, expect, it } from "vitest";
import { getDefaultMentionItems, getRankedDefaultMentionItems } from "./defaultMentionItems";

const person = (id: string, name: string, position?: string) => ({
  id,
  user: { name },
  pinnedBy: position === undefined ? null : { position },
});

const circle = (id: string, name: string, pinPosition?: string) => ({
  pinPosition: pinPosition ?? null,
  team: { id, name },
});

describe("getDefaultMentionItems", () => {
  it("lists displayable people before available circles", () => {
    const items = getDefaultMentionItems({
      circles: [
        { team: null },
        {
          team: {
            emoji: "💬",
            id: "circle-1",
            image: "circle-image",
            name: "General",
          },
        },
      ],
      imageResolver: (image) =>
        image === undefined ? undefined : `https://cdn.example.com/${image}`,
      people: [
        { id: "member-missing-name", user: { firstName: null, lastName: "Member" } },
        {
          id: "member-1",
          subtitle: "CEO / Co-founder",
          user: {
            firstName: null,
            image: "avatar-key",
            lastName: null,
            name: "Fabia B.",
          },
        },
      ],
    });

    expect(items).toEqual([
      {
        id: "member-missing-name",
        imageUrl: null,
        subtitle: null,
        text: "Member",
        type: "person",
      },
      {
        id: "member-1",
        imageUrl: "https://cdn.example.com/avatar-key",
        subtitle: "CEO / Co-founder",
        text: "Fabia B.",
        type: "person",
      },
      {
        emoji: "💬",
        id: "circle-1",
        imageUrl: "https://cdn.example.com/circle-image",
        text: "General",
        type: "circle",
      },
    ]);
  });
});

describe("getRankedDefaultMentionItems", () => {
  it("puts pins first in pin order, then frecent picks, then everyone else as listed", () => {
    const scores: Record<string, number> = {
      "member:member-frecent": 40,
      "member:member-sometimes": 5,
      "circle:circle-frecent": 12,
    };
    const items = getRankedDefaultMentionItems({
      circles: [
        circle("circle-plain", "Plain"),
        circle("circle-frecent", "Frecent"),
        circle("circle-pinned", "Pinned", "a0"),
      ],
      imageResolver: () => undefined,
      people: [
        person("member-plain", "Plain Person"),
        person("member-sometimes", "Sometimes Picked"),
        person("member-pinned-second", "Second Pin", "a1"),
        person("member-frecent", "Often Picked"),
        person("member-pinned-first", "First Pin", "a0"),
        person("member-later", "Later Person"),
      ],
      frecency: { scoreFor: (key) => scores[key] ?? 0 },
    });

    expect(items.map(({ type, id }) => `${type}:${id}`)).toEqual([
      "person:member-pinned-first",
      "person:member-pinned-second",
      "person:member-frecent",
      "person:member-sometimes",
      "person:member-plain",
      "person:member-later",
      "circle:circle-pinned",
      "circle:circle-frecent",
      "circle:circle-plain",
    ]);
  });
});

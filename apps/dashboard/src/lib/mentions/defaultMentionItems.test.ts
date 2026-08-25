import { describe, expect, it } from "vitest";
import { getDefaultMentionItems } from "./defaultMentionItems";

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

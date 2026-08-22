import { describe, expect, it } from "vitest";
import { getDefaultMentionItems } from "./defaultMentionItems";

describe("getDefaultMentionItems", () => {
  it("lists named people before available circles", () => {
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
          user: { firstName: "Fabia", image: "avatar-key", lastName: "Becaus" },
        },
      ],
    });

    expect(items).toEqual([
      {
        id: "member-1",
        imageUrl: "https://cdn.example.com/avatar-key",
        subtitle: "CEO / Co-founder",
        text: "Fabia Becaus",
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

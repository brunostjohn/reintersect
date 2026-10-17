/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { customEmojiItems } from "./customEmojiItems";

const emoji = (id: string) => ({ id, name: id });

describe("customEmojiItems", () => {
  it("renders no label and no card without emoji", () => {
    expect(customEmojiItems({ emoji: [], editingId: null })).toEqual([]);
  });

  it("puts the label above the emoji card", () => {
    const items = customEmojiItems({ emoji: [emoji("a"), emoji("b")], editingId: null });

    expect(items).toEqual([
      { kind: "label", key: "label" },
      { kind: "emoji", key: "a", emoji: emoji("a"), edge: "first" },
      { kind: "emoji", key: "b", emoji: emoji("b"), edge: "last" },
    ]);
  });

  it("gives the row being edited its own kind so it recycles apart", () => {
    const items = customEmojiItems({
      emoji: [emoji("a"), emoji("b"), emoji("c")],
      editingId: "b",
    });

    expect(items.map((item) => item.kind)).toEqual(["label", "emoji", "editingEmoji", "emoji"]);
  });
});

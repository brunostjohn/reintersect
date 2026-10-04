// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import { contentToPlainText } from "./contentToPlainText";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const [{ Node }, { StarterKit }] = await Promise.all([
    import("@tiptap/core"),
    import("@tiptap/starter-kit"),
  ]);
  const Mention = Node.create({
    name: "mention",
    group: "inline",
    inline: true,
    atom: true,
    addAttributes: () => ({ text: { default: null } }),
    renderHTML: ({ node }) => ["span", {}, `@${node.attrs.text}`],
  });

  return { getReadOnlyPresetExtensions: () => [StarterKit, Mention] };
});

const content: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "A & B asked " },
        {
          type: "mention",
          attrs: { id: "member-1", text: "Fabia Becaus", itemType: "person" },
        },
      ],
    },
  ],
};

describe("contentToPlainText", () => {
  it("decodes entities and renders mentions as user-facing text", () => {
    expect(contentToPlainText(content, "posts")).toBe("A & B asked @Fabia Becaus");
  });
});

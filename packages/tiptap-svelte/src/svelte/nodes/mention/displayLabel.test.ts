// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import { getMentionDisplayLabel, getPostMentionDisplayLabel } from "./displayLabel";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});

describe("mention display labels", () => {
  it("prefers the current Zero label", () => {
    expect(getMentionDisplayLabel("Renamed person", "Original person")).toBe("Renamed person");
  });

  it("keeps the serialized label while the Zero row is unavailable", () => {
    expect(getMentionDisplayLabel(undefined, "Original circle")).toBe("Original circle");
  });

  it("renders the current post title from Tiptap content", () => {
    const title: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Current " },
            { type: "text", marks: [{ type: "bold" }], text: "post title" },
          ],
        },
      ],
    };

    expect(getPostMentionDisplayLabel(title, "Original post title")).toBe("Current post title");
  });

  it("uses the serialized post title before the Zero row arrives", () => {
    expect(getPostMentionDisplayLabel(undefined, "Original post title")).toBe(
      "Original post title",
    );
  });
});

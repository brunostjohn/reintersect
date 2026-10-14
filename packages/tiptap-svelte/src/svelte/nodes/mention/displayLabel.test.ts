// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import {
  conversationTitleContent,
  conversationTitleLabel,
  getMentionDisplayLabel,
} from "./displayLabel";

vi.mock("#svelte/readOnlyPresets/presets.ts", async () => {
  const { StarterKit } = await import("@tiptap/starter-kit");

  return { getReadOnlyPresetExtensions: () => [StarterKit] };
});

const WRITTEN_TITLE: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Current " },
        { type: "text", marks: [{ type: "bold" }], text: "conversation title" },
      ],
    },
  ],
};

const EMPTY_TITLE: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

describe("mention display labels", () => {
  it("prefers the current Zero label", () => {
    expect(getMentionDisplayLabel("Renamed person", "Original person")).toBe("Renamed person");
  });

  it("keeps the serialized label while the Zero row is unavailable", () => {
    expect(getMentionDisplayLabel(undefined, "Original circle")).toBe("Original circle");
  });

  it("renders the written conversation title from Tiptap content", () => {
    expect(conversationTitleLabel({ title: WRITTEN_TITLE }, "Original title")).toBe(
      "Current conversation title",
    );
  });

  it("lets the written title win over the machine title", () => {
    expect(
      conversationTitleLabel(
        { title: WRITTEN_TITLE, aiGeneratedTitle: "Machine title" },
        "Original title",
      ),
    ).toBe("Current conversation title");
  });

  it("uses the machine title for a conversation derived from chat", () => {
    expect(
      conversationTitleLabel(
        { title: EMPTY_TITLE, aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am" },
        "Untitled conversation",
      ),
    ).toBe("Weekly planning call moved to Tuesday at 10am");
  });

  it("falls back to the given label when the conversation has neither title", () => {
    expect(
      conversationTitleLabel(
        { title: EMPTY_TITLE, aiGeneratedTitle: null },
        "Untitled conversation",
      ),
    ).toBe("Untitled conversation");
  });

  it("uses the serialized title before the Zero row arrives", () => {
    expect(conversationTitleLabel(undefined, "Original title")).toBe("Original title");
  });
});

describe("conversationTitleContent", () => {
  it("keeps the written title document", () => {
    expect(
      conversationTitleContent(
        { title: WRITTEN_TITLE, aiGeneratedTitle: "Machine title" },
        "Untitled conversation",
      ),
    ).toBe(WRITTEN_TITLE);
  });

  it("renders the machine title as text for a conversation derived from chat", () => {
    expect(
      conversationTitleContent(
        { title: EMPTY_TITLE, aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am" },
        "Untitled conversation",
      ),
    ).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Weekly planning call moved to Tuesday at 10am" }],
        },
      ],
    });
  });

  it("renders the fallback label when the conversation has neither title", () => {
    expect(
      conversationTitleContent(
        { title: EMPTY_TITLE, aiGeneratedTitle: null },
        "Untitled conversation",
      ),
    ).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Untitled conversation" }] }],
    });
  });
});

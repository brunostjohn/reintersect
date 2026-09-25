// @vitest-environment jsdom

import { TiptapContentTypeSchema } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it, vi } from "vitest";
import { getPresetExtensions } from "./presets";

vi.mock("@reintersect/ui", () => ({}));

describe("editor presets", () => {
  it.each(TiptapContentTypeSchema.literals)(
    "passes onEmptyEscape through the %s preset",
    (type) => {
      const onEmptyEscape = () => true;
      const contexts = new Map();

      const collapseSelectionExtension = getPresetExtensions(type, contexts, {
        onEmptyEscape,
      }).find(({ name }) => name === "collapseSelectionOnEscape");

      expect(collapseSelectionExtension?.options.onEmptyEscape).toBe(onEmptyEscape);
    },
  );
});

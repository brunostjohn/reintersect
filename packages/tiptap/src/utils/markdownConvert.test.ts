import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  convertToMarkdownConsistentWithBrowser,
  convertToMarkdownConsistentWithBrowserLegacy,
} from "./markdownConvert";

const title = (text: string): JSONContent => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

describe("convertToMarkdownConsistentWithBrowser", () => {
  it("returns plain text with entities decoded", () => {
    expect(convertToMarkdownConsistentWithBrowser(title("A & B"), "title")).toBe("A & B");
  });

  it("legacy variant keeps the pre-decoding output", () => {
    expect(convertToMarkdownConsistentWithBrowserLegacy(title("A & B"), "title")).toBe("A &amp; B");
  });
});

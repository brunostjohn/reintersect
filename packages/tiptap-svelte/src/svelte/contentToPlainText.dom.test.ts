// @vitest-environment jsdom

import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import { generateHTML, type JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { contentToPlainText } from "./contentToPlainText";
import { NODE_PLAIN_TEXT_CASES, PLAIN_TEXT_FIXTURES } from "./contentToPlainTextFixtures";

const BLOCK_BOUNDARY = /<\/(?:p|div|h[1-6]|li|blockquote|pre|figcaption|td|th|tr)>|<br\s*\/?>/gi;

const domSerializedText = (content: JSONContent, type: TiptapContentType) =>
  (
    new DOMParser().parseFromString(
      generateHTML(content, getReadOnlyPresetExtensions(type, { editable: false })).replace(
        BLOCK_BOUNDARY,
        "$& ",
      ),
      "text/html",
    ).body.textContent ?? ""
  )
    .replace(/\u00A0/gu, " ")
    .replace(/\s{2,}/gu, " ")
    .trim();

describe("contentToPlainText in the browser", () => {
  it.each(PLAIN_TEXT_FIXTURES)("matches the DOM serializer's text for %s", (type, content) => {
    expect(contentToPlainText(content, type)).toBe(domSerializedText(content, type));
  });

  it.each(NODE_PLAIN_TEXT_CASES)(
    "matches the DOM serializer's text for a %s",
    (_, type, content) => {
      expect(contentToPlainText(content, type)).toBe(domSerializedText(content, type));
    },
  );
});

// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { documentNode, voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { generateJSON, getHTMLFromFragment, getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it, vi } from "vitest";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";

vi.mock("@reintersect/ui", () => ({}));

const MEMO = {
  id: "upload-1",
  durationMs: 102_000,
  peaks: [0, 0.25, 1],
  mimeType: "audio/webm",
  size: 48_000,
};

const messagesExtensions = () => getReadOnlyPresetExtensions("messages", { editable: false });

const renderedHtml = (content: JSONContent) => {
  const schema = getSchema(messagesExtensions());

  return getHTMLFromFragment(Node.fromJSON(schema, content).content, schema);
};

describe("read-only voice memo", () => {
  it.each(["posts", "comments", "messages", "decisions"] as const)(
    "renders a stored memo in %s as a chip that keeps its attrs",
    (type) => {
      const extensions = getReadOnlyPresetExtensions(type, { editable: false });
      const schema = getSchema(extensions);
      const content = documentNode([voiceMemoNode(MEMO)]);
      const html = getHTMLFromFragment(Node.fromJSON(schema, content).content, schema);

      expect(html).toContain('data-type="voiceMemo"');
      expect(html).toContain('data-peaks="[0,0.25,1]"');
      expect(html).toContain(m.editor_voice_memo_duration({ duration: "1:42" }));
      expect(generateJSON(html, extensions)).toEqual(content);
    },
  );

  it("names a memo whose attrs do not decode without a duration", () => {
    const html = renderedHtml(
      documentNode([{ type: "voiceMemo", attrs: { ...MEMO, mimeType: "video/mp4" } }]),
    );

    expect(html).toContain(`>${m.editor_voice_memo()}<`);
    expect(html).not.toContain("1:42");
  });

  it("drops a memo element whose attrs do not decode when parsing HTML", () => {
    const html = '<div data-type="voiceMemo" data-id="upload-1" data-peaks="oops"></div>';

    expect(generateJSON(html, messagesExtensions())).toEqual(documentNode([{ type: "paragraph" }]));
  });

  it("keeps the memo out of comments that take no uploads", () => {
    expect(
      getSchema(getReadOnlyPresetExtensions("comments", { allowUploads: false })).nodes.voiceMemo,
    ).toBeUndefined();
  });
});

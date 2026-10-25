// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { Editor, getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { voiceMemoNode } from "./attrs.ts";
import { VoiceMemo } from "./voiceMemo.ts";

const extensions = [StarterKit, VoiceMemo().baseNodeCreate()];

const memoAttrs = {
  id: "upload-1",
  durationMs: 102_000,
  peaks: [0.125, 0.5, 1],
  mimeType: "audio/webm",
  size: 48_000,
};

const doc = (...content: JSONContent[]) => ({ type: "doc", content });

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const createEditor = (content: JSONContent) => {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({ element, extensions, content });
  editors.push(editor);

  return editor;
};

describe("voiceMemo node", () => {
  it("round-trips through HTML with its waveform", () => {
    const content = doc(voiceMemoNode(memoAttrs));
    const html = generateHTML(content, extensions);

    expect(html).toContain('data-type="voiceMemo"');
    expect(html).toContain('data-mime-type="audio/webm"');
    expect(html).toContain("Voice memo (1:42)");
    expect(generateJSON(html, extensions)).toEqual(content);
  });

  it("round-trips a memo without a waveform", () => {
    const content = doc(voiceMemoNode({ ...memoAttrs, peaks: [] }));

    expect(generateJSON(generateHTML(content, extensions), extensions)).toEqual(content);
  });

  it.each([
    ["a non-audio mime type", 'data-peaks="[]" data-mime-type="video/mp4"'],
    ["a waveform that is not JSON", 'data-peaks="loud" data-mime-type="audio/webm"'],
  ])("drops an element with %s", (_, attributes) => {
    const html = `<div data-type="voiceMemo" data-id="upload-1" data-duration-ms="1000" data-size="1" ${attributes}></div>`;

    expect(generateJSON(html, extensions)).toEqual(doc({ type: "paragraph" }));
  });

  it("reads as its duration in plain text", () => {
    const editor = createEditor(doc(voiceMemoNode(memoAttrs)));

    expect(editor.getText()).toBe("Voice memo (1:42)");
  });

  it("is an atom block in every content type that holds uploads", () => {
    const schema = getSchema(extensions);

    expect(schema.nodes.voiceMemo?.spec.atom).toBe(true);
    expect(schema.nodes.voiceMemo?.isBlock).toBe(true);

    for (const type of ["comments", "messages", "posts"] as const) {
      expect(getSchema(getBaseExtensions({ type })).nodes.voiceMemo).toBeDefined();
    }

    expect(getSchema(getBaseExtensions({ type: "title" })).nodes.voiceMemo).toBeUndefined();
  });
});

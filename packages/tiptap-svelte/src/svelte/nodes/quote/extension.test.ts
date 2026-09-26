// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { quoteNode } from "@reintersect/tiptap/isomorphic";
import { Editor, getSchema } from "@tiptap/core";
import { generateHTML } from "@tiptap/html";
import { describe, expect, it, vi } from "vitest";
import { getDocStatus } from "#svelte/editor/docStatus.ts";
import { getCommentsPreset } from "#svelte/editor/presets/comments.ts";
import { getPostsPreset } from "#svelte/editor/presets/posts.ts";

vi.mock("@reintersect/ui", () => ({}));

const presets = [
  ["comments", () => getCommentsPreset({ contexts: new Map() })],
  ["posts", () => getPostsPreset({ contexts: new Map() })],
] as const;

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const quoted = quoteNode({
  source: { kind: "reply", id: "reply-1" },
  anchor: { exact: "Ship it", prefix: "", suffix: " on Friday", start: 0 },
  content: [paragraph("Ship it on Friday"), paragraph("Then tell the team")],
});

describe("editor quote node", () => {
  it.each(presets)("installs quote paste with the %s quote node", (_name, preset) => {
    const extensions = preset();
    const editor = new Editor({ element: null, extensions });
    const installed = editor.extensionManager.extensions.map(({ name }) => name);

    expect(extensions.some((extension) => extension.name === "quote")).toBe(true);
    expect(installed).toContain("quotePaste");
    editor.destroy();
  });

  it.each(presets)("registers an atomic quote in the %s preset", (_name, preset) => {
    const { quote } = getSchema(preset()).nodes;

    expect(quote?.spec.atom).toBe(true);
    expect(quote?.spec.content).toBe("block+");
  });

  it.each(presets)("renders %s quotes without stray separators", (_name, preset) => {
    const html = generateHTML({ type: "doc", content: [quoted, paragraph("Agreed")] }, preset());

    expect(html).not.toMatch(/>,|,</);
    expect(html).toContain('class="rei-quote-body"');
    expect(html).toContain('href="#reply-reply-1"');
    expect(html).toContain("<p>Ship it on Friday</p><p>Then tell the team</p>");
  });

  it.each(presets)("keeps a quote-only %s document from being sent", (_name, preset) => {
    const editor = new Editor({
      element: null,
      extensions: preset(),
      content: { type: "doc", content: [quoted, { type: "paragraph" }] },
    });

    expect(getDocStatus(editor.state.doc)).toMatchObject({ isEmpty: true, ready: false });

    editor.commands.insertContentAt(editor.state.doc.content.size - 1, "Agreed");

    expect(getDocStatus(editor.state.doc)).toMatchObject({ isEmpty: false, ready: true });
    editor.destroy();
  });
});

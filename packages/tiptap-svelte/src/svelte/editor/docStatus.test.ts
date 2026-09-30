// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import { getContentStatus, Poll, Quote, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Editor, Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterAll, describe, expect, it } from "vitest";
import { getDocStatus } from "./docStatus";

const FilePlaceholder = Node.create({ name: "filePlaceholder", group: "block", atom: true });
const ImagePlaceholder = Node.create({ name: "imagePlaceholder", group: "block", atom: true });
const MediaPlaceholder = Node.create({ name: "mediaPlaceholder", group: "block", atom: true });

// element: null keeps the editor headless so the placeholder stubs never need DOM renderers.
const editor = new Editor({
  element: null,
  extensions: [
    StarterKit,
    FilePlaceholder,
    ImagePlaceholder,
    MediaPlaceholder,
    Quote().baseNodeCreate(),
    Poll().baseNodeCreate(),
  ],
});

afterAll(() => {
  editor.destroy();
});

const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (value: string): JSONContent => ({ type: "text", text: value });

const quoted = quoteNode({
  source: { kind: "reply", id: "reply-1" },
  anchor: { exact: "Ship it", prefix: "", suffix: "", start: 0 },
  content: [paragraph(text("Ship it"))],
});

const cases: Array<[string, JSONContent | null]> = [
  [
    "incomplete poll",
    {
      type: "doc",
      content: [
        {
          type: "poll",
          attrs: {
            id: "poll",
            question: "",
            options: [
              { id: "a", label: "" },
              { id: "b", label: "" },
            ],
            allowMultiple: false,
            closesAt: null,
            published: false,
          },
        },
      ],
    },
  ],
  [
    "complete poll",
    {
      type: "doc",
      content: [
        {
          type: "poll",
          attrs: {
            id: "poll",
            question: "When?",
            options: [
              { id: "a", label: "Monday" },
              { id: "b", label: "Tuesday" },
            ],
            allowMultiple: false,
            closesAt: null,
            published: false,
          },
        },
      ],
    },
  ],
  ["empty document", null],
  ["single empty paragraph", { type: "doc", content: [paragraph()] }],
  ["whitespace-only text", { type: "doc", content: [paragraph(text("   "))] }],
  [
    "whitespace-only marked text",
    {
      type: "doc",
      content: [paragraph({ type: "text", text: "   ", marks: [{ type: "bold" }] })],
    },
  ],
  [
    "hard breaks and whitespace",
    { type: "doc", content: [paragraph({ type: "hardBreak" }, text(" "), { type: "hardBreak" })] },
  ],
  ["real text", { type: "doc", content: [paragraph(text("hello"))] }],
  [
    "trailing empty paragraphs",
    { type: "doc", content: [paragraph(text("hello")), paragraph(), paragraph(text("  "))] },
  ],
  [
    "heading only",
    { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [text("h")] }] },
  ],
  ["empty heading", { type: "doc", content: [{ type: "heading", attrs: { level: 2 } }] }],
  ["empty blockquote", { type: "doc", content: [{ type: "blockquote", content: [paragraph()] }] }],
  ["file placeholder", { type: "doc", content: [{ type: "filePlaceholder" }] }],
  ["pending media", { type: "doc", content: [{ type: "mediaPlaceholder" }] }],
  [
    "image placeholder after text",
    { type: "doc", content: [paragraph(text("uploading")), { type: "imagePlaceholder" }] },
  ],
  [
    "nested placeholder",
    {
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [{ type: "filePlaceholder" }],
        },
      ],
    },
  ],
  ["quote only", { type: "doc", content: [quoted, paragraph()] }],
  ["quote with a reply", { type: "doc", content: [quoted, paragraph(text("Agreed"))] }],
];

describe("getDocStatus", () => {
  it.each(cases)("matches getContentStatus for %s", (_name, content) => {
    editor.commands.setContent(content, { emitUpdate: false });

    const docStatus = getDocStatus(editor.state.doc);
    const jsonStatus = getContentStatus(editor.getJSON());

    expect({
      hasPlaceholder: docStatus.hasPlaceholder,
      isEmpty: docStatus.isEmpty,
      ready: docStatus.ready,
    }).toStrictEqual({
      hasPlaceholder: jsonStatus.hasPlaceholder,
      isEmpty: jsonStatus.isEmpty,
      ready: jsonStatus.ready,
    });
  });

  it("keeps a quote-only document from being sent", () => {
    editor.commands.setContent(
      { type: "doc", content: [quoted, paragraph()] },
      { emitUpdate: false },
    );

    expect(getDocStatus(editor.state.doc)).toStrictEqual({
      hasPlaceholder: false,
      isEmpty: true,
      ready: false,
    });
    expect(editor.isEmpty).toBe(false);
  });
});

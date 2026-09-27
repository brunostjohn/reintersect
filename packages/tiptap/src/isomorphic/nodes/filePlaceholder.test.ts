// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { File } from "./file";
import { FilePlaceholder } from "./filePlaceholder";

const editors: Editor[] = [];

const makeEditor = () => {
  const editor = new Editor({
    content: {
      content: [
        {
          attrs: { id: "pending-1", size: 18, title: "notes.txt", type: "text/plain" },
          type: "filePlaceholder",
        },
      ],
      type: "doc",
    },
    element: document.createElement("div"),
    extensions: [StarterKit, File, FilePlaceholder],
  });
  editors.push(editor);

  return editor;
};

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("replaceFilePlaceholder", () => {
  it("carries the page count and text preview onto the file node", () => {
    const editor = makeEditor();

    editor.commands.replaceFilePlaceholder("pending-1", {
      id: "file-1",
      pages: 3,
      preview: "first line\nsecond",
      size: 18,
      title: "notes.txt",
      type: "text/plain",
    });

    expect(editor.getJSON().content?.[0]).toMatchObject({
      attrs: { id: "file-1", pages: 3, preview: "first line\nsecond", size: 18 },
      type: "file",
    });
  });

  it("stores no preview when the upload captured none", () => {
    const editor = makeEditor();

    editor.commands.replaceFilePlaceholder("pending-1", {
      id: "file-1",
      size: 18,
      title: "notes.txt",
      type: "text/plain",
    });

    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({ pages: null, preview: null });
  });
});

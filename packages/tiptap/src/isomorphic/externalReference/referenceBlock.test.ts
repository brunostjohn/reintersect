// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { Editor, getSchema } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Effect, Either, Schema } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { TiptapDocumentValidationSchema, TiptapTitleSchema } from "#isomorphic/validators.ts";
import { convertToMarkdown, convertToPlainText } from "#server/index.ts";
import { externalReferenceText } from "./attrs.ts";
import { makeReferenceBlockNode } from "./referenceBlock.ts";

const attrs = {
  provider: "github" as const,
  identifier: "acme/repo#123",
  url: "https://github.com/acme/repo/pull/123",
  title: "Cap the memory window",
};

const paragraph = (text?: string): JSONContent =>
  text === undefined
    ? { type: "paragraph" }
    : { type: "paragraph", content: [{ type: "text", text }] };

const document: JSONContent = {
  type: "doc",
  content: [paragraph("Before"), makeReferenceBlockNode(attrs), paragraph("After")],
};

const decodeDocument = Schema.decodeUnknownEither(TiptapDocumentValidationSchema);

const editors: Editor[] = [];

const makeEditor = (content: JSONContent) => {
  const element = window.document.createElement("div");
  window.document.body.appendChild(element);
  const editor = new Editor({ element, content, extensions: getBaseExtensions({ type: "posts" }) });

  editors.push(editor);
  return editor;
};

const press = (editor: Editor, key: string) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
  );
};

const blockPos = (editor: Editor) => {
  const positions: number[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "referenceBlock") positions.push(pos);
  });
  return positions[0] ?? -1;
};

const nodeTypes = (editor: Editor) => (editor.getJSON().content ?? []).map((node) => node.type);

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.view.dom.parentElement?.remove();
    editor.destroy();
  }
});

describe("referenceBlock serialization", () => {
  const extensions = getBaseExtensions({ type: "posts" });

  it("round-trips through HTML and JSON with a labelled anchor", () => {
    const html = generateHTML(document, extensions);

    expect(html).toContain('<div data-type="referenceBlock" data-provider="github"');
    expect(html).toContain(`data-url="${attrs.url}"`);
    expect(html).toContain(
      `<a href="${attrs.url}" rel="noopener noreferrer" target="_blank">acme/repo#123 · Cap the memory window</a>`,
    );
    expect(generateJSON(html, extensions)).toEqual(document);
    expect(getSchema(extensions).nodeFromJSON(document).toJSON()).toEqual(document);
  });

  it("writes the chip text into plain text and the url into Markdown", async () => {
    expect(await Effect.runPromise(convertToPlainText("posts", document))).toContain(
      externalReferenceText(attrs),
    );
    expect(await Effect.runPromise(convertToMarkdown("comments", document))).toContain(attrs.url);
  });
});

describe("referenceBlock validation", () => {
  it.each(["posts", "comments"] as const)("accepts a block in %s", (type) => {
    expect(Either.isRight(decodeDocument({ type, document }))).toBe(true);
  });

  it.each(["messages", "decisions", "agentPrompt", "title"] as const)(
    "rejects a block in %s",
    (type) => {
      expect(Either.isLeft(decodeDocument({ type, document }))).toBe(true);
    },
  );

  it("rejects a block whose attrs do not decode", () => {
    const invalid = {
      type: "doc",
      content: [{ type: "referenceBlock", attrs: { ...attrs, identifier: "acme/repo#999" } }],
    };

    expect(Either.isLeft(decodeDocument({ type: "posts", document: invalid }))).toBe(true);
  });

  it("keeps blocks out of titles", () => {
    expect(Either.isLeft(Schema.decodeUnknownEither(TiptapTitleSchema)(document))).toBe(true);
  });
});

describe("referenceBlock keyboard", () => {
  it("selects the block on Backspace at the start of the next paragraph, then deletes it", () => {
    const editor = makeEditor(document);
    const pos = blockPos(editor);
    const after = pos + (editor.state.doc.nodeAt(pos)?.nodeSize ?? 0);

    editor.commands.setTextSelection(after + 1);
    press(editor, "Backspace");

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(pos);

    press(editor, "Backspace");

    expect(nodeTypes(editor)).toEqual(["paragraph", "paragraph"]);
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$from.parent.textContent).toBe("After");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
  });

  it("selects the block on Delete at the end of the previous paragraph", () => {
    const editor = makeEditor(document);

    editor.commands.setTextSelection(1 + "Before".length);
    press(editor, "Delete");

    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    expect(editor.state.selection.from).toBe(blockPos(editor));

    press(editor, "Delete");

    expect(nodeTypes(editor)).toEqual(["paragraph", "paragraph"]);
  });

  it("leaves an empty paragraph when the block was the only content", () => {
    const editor = makeEditor({ type: "doc", content: [makeReferenceBlockNode(attrs)] });

    editor.commands.setNodeSelection(0);
    press(editor, "Backspace");

    expect(editor.getJSON()).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
    expect(editor.state.selection.from).toBe(1);
  });

  it("opens a paragraph after a selected block on Enter", () => {
    const editor = makeEditor(document);
    const pos = blockPos(editor);
    const end = pos + (editor.state.doc.nodeAt(pos)?.nodeSize ?? 0);

    editor.commands.setNodeSelection(pos);
    press(editor, "Enter");

    expect(nodeTypes(editor)).toEqual(["paragraph", "referenceBlock", "paragraph", "paragraph"]);
    expect(editor.state.selection.from).toBe(end + 1);
    expect(editor.state.selection.$from.parent.childCount).toBe(0);
  });
});

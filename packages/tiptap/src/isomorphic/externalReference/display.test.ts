// @vitest-environment jsdom
import type { JSONContent } from "@tiptap/core";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { makeExternalReferenceNode } from "./attrs.ts";
import { referenceDisplayOf } from "./display.ts";
import { makeReferenceBlockNode } from "./referenceBlock.ts";

const attrs = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123/fix",
  title: "Fix retries",
};

const text = (value: string): JSONContent => ({ type: "text", text: value });

const linkText: JSONContent = {
  type: "text",
  text: attrs.url,
  marks: [
    {
      type: "link",
      attrs: {
        href: attrs.url,
        target: "_blank",
        rel: "noopener noreferrer nofollow",
        class: null,
        title: null,
      },
    },
  ],
};

const paragraph = (...content: JSONContent[]): JSONContent =>
  content.length === 0 ? { type: "paragraph" } : { type: "paragraph", content };

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const editors: Editor[] = [];

const makeEditor = (content: JSONContent) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: getBaseExtensions({ type: "posts" }),
  });

  editors.push(editor);
  return editor;
};

const positionOf = (editor: Editor, type: string) => {
  const positions: number[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === type) positions.push(pos);
  });
  return positions[0] ?? -1;
};

const linkPosition = (editor: Editor) => {
  const positions: number[] = [];

  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some((mark) => mark.type.name === "link")) positions.push(pos);
  });
  return positions[0] ?? -1;
};

const withPriorEdit = (editor: Editor) => {
  editor.commands.insertContentAt(editor.state.doc.content.size - 1, "!");
  return editor.getJSON();
};

const expectOneUndoStep = (editor: Editor, before: JSONContent) => {
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
};

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("referenceDisplayOf", () => {
  it("names chips, blocks and link text and ignores everything else", () => {
    const editor = makeEditor(
      doc(
        paragraph(makeExternalReferenceNode(attrs), linkText, text(" plain")),
        makeReferenceBlockNode(attrs),
      ),
    );
    const { doc: state } = editor.state;

    expect(referenceDisplayOf(state.child(0).child(0))).toBe("chip");
    expect(referenceDisplayOf(state.child(0).child(1))).toBe("link");
    expect(referenceDisplayOf(state.child(0).child(2))).toBeUndefined();
    expect(referenceDisplayOf(state.child(1))).toBe("block");
  });
});

describe("setReferenceDisplay", () => {
  it("keeps a native message's identity and chat hash through block, chip, link and block", () => {
    const message = {
      provider: "reintersect" as const,
      identifier: "message:message_1",
      url: "https://app.reintersect.com/circles/eng#chat-message_1",
      title: "Message",
    };
    const editor = makeEditor(doc(makeReferenceBlockNode(message), paragraph()));

    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "referenceBlock"),
      display: "chip",
    });
    expect(editor.state.doc.nodeAt(positionOf(editor, "externalReference"))?.attrs).toEqual(
      message,
    );
    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "externalReference"),
      display: "link",
    });

    const from = linkPosition(editor);
    const link = editor.state.doc.nodeAt(from);

    expect(link?.text).toBe(message.url);
    expect(link?.marks.find((mark) => mark.type.name === "link")?.attrs.href).toBe(message.url);
    editor.commands.linkToReference({ from, to: from, attrs: message, display: "block" });
    expect(editor.state.doc.nodeAt(positionOf(editor, "referenceBlock"))?.attrs).toEqual(message);
  });

  it("moves a chip in the middle of a paragraph into a block after that paragraph", () => {
    const editor = makeEditor(
      doc(paragraph(text("See "), makeExternalReferenceNode(attrs), text(" today"))),
    );
    const before = withPriorEdit(editor);

    expect(
      editor.commands.setReferenceDisplay({
        pos: positionOf(editor, "externalReference"),
        display: "block",
      }),
    ).toBe(true);
    expect(editor.getJSON()).toEqual(
      doc(paragraph(text("See  today!")), makeReferenceBlockNode(attrs), paragraph()),
    );
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(positionOf(editor, "referenceBlock") + 2);
    expectOneUndoStep(editor, before);
  });

  it("replaces a paragraph that held only the chip", () => {
    const editor = makeEditor(
      doc(paragraph(makeExternalReferenceNode(attrs), text(" ")), paragraph(text("Next"))),
    );
    const before = withPriorEdit(editor);

    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "externalReference"),
      display: "block",
    });

    expect(editor.getJSON()).toEqual(doc(makeReferenceBlockNode(attrs), paragraph(text("Next!"))));
    expect(editor.state.selection.from).toBe(positionOf(editor, "referenceBlock") + 2);
    expectOneUndoStep(editor, before);
  });

  it("turns a block into a chip and back, one undo step each", () => {
    const original = doc(
      paragraph(text("Before")),
      makeReferenceBlockNode(attrs),
      paragraph(text("After")),
    );
    const editor = makeEditor(original);

    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "referenceBlock"),
      display: "chip",
    });
    const asChip = editor.getJSON();

    expect(asChip).toEqual(
      doc(
        paragraph(text("Before")),
        paragraph(makeExternalReferenceNode(attrs)),
        paragraph(text("After")),
      ),
    );
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.$from.nodeBefore?.type.name).toBe("externalReference");

    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "externalReference"),
      display: "block",
    });

    expect(editor.getJSON()).toEqual(original);
    expectOneUndoStep(editor, asChip);
    expectOneUndoStep(editor, original);
  });

  it("turns a chip into link text and leaves the cursor after it", () => {
    const editor = makeEditor(
      doc(paragraph(text("See "), makeExternalReferenceNode(attrs), text(" today"))),
    );
    const before = withPriorEdit(editor);

    editor.commands.setReferenceDisplay({
      pos: positionOf(editor, "externalReference"),
      display: "link",
    });

    expect(editor.getJSON()).toEqual(doc(paragraph(text("See "), linkText, text(" today!"))));
    expect(editor.state.selection.from).toBe(1 + "See ".length + attrs.url.length);
    expectOneUndoStep(editor, before);
  });

  it("turns a block into a paragraph holding link text", () => {
    const editor = makeEditor(doc(makeReferenceBlockNode(attrs), paragraph(text("After"))));
    const before = withPriorEdit(editor);

    editor.commands.setReferenceDisplay({ pos: 0, display: "link" });

    expect(editor.getJSON()).toEqual(doc(paragraph(linkText), paragraph(text("After!"))));
    expect(editor.state.selection.from).toBe(1 + attrs.url.length);
    expectOneUndoStep(editor, before);
  });

  it("refuses positions that do not hold a reference node", () => {
    const editor = makeEditor(doc(paragraph(text("Plain"))));

    expect(editor.commands.setReferenceDisplay({ pos: 1, display: "block" })).toBe(false);
  });
});

describe("linkToReference", () => {
  it("turns a link at the end of the document into a block and appends a paragraph", () => {
    const editor = makeEditor(doc(paragraph(text("Read "), linkText)));
    const before = editor.getJSON();
    const inside = linkPosition(editor) + 3;

    editor.commands.linkToReference({ from: inside, to: inside, attrs, display: "block" });

    expect(editor.getJSON()).toEqual(
      doc(paragraph(text("Read ")), makeReferenceBlockNode(attrs), paragraph()),
    );
    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect(editor.state.selection.from).toBe(positionOf(editor, "referenceBlock") + 2);
    expectOneUndoStep(editor, before);
  });

  it("keeps a block made from a link inside a list item within that item", () => {
    const list = (...item: JSONContent[]): JSONContent => ({
      type: "bulletList",
      content: [{ type: "listItem", content: item }],
    });
    const editor = makeEditor(
      doc(list(paragraph(text("Read "), linkText, text(" now"))), paragraph()),
    );
    const before = editor.getJSON();
    const from = linkPosition(editor);

    editor.commands.linkToReference({ from, to: from + attrs.url.length, attrs, display: "block" });

    expect(editor.getJSON()).toEqual(
      doc(
        list(paragraph(text("Read  now")), makeReferenceBlockNode(attrs), paragraph()),
        paragraph(),
      ),
    );
    expectOneUndoStep(editor, before);
  });

  it("turns a link into a chip, adding a space when the link ends the paragraph", () => {
    const editor = makeEditor(doc(paragraph(text("Read "), linkText)));
    const before = editor.getJSON();
    const inside = linkPosition(editor) + 3;

    editor.commands.linkToReference({ from: inside, to: inside, attrs, display: "chip" });

    expect(editor.getJSON()).toEqual(
      doc(paragraph(text("Read "), makeExternalReferenceNode(attrs), text(" "))),
    );
    expect(editor.state.selection.from).toBe(editor.state.doc.child(0).nodeSize - 1);
    expectOneUndoStep(editor, before);
  });

  it("does nothing for the link display", () => {
    const editor = makeEditor(doc(paragraph(linkText)));

    expect(editor.commands.linkToReference({ from: 1, to: 1, attrs, display: "link" })).toBe(false);
  });
});

describe("removeReference", () => {
  it("removes a block and leaves the cursor at the start of the next paragraph", () => {
    const editor = makeEditor(
      doc(paragraph(text("Before")), makeReferenceBlockNode(attrs), paragraph(text("After"))),
    );
    const before = editor.getJSON();

    editor.commands.removeReference({ pos: positionOf(editor, "referenceBlock") });

    expect(editor.getJSON()).toEqual(doc(paragraph(text("Before")), paragraph(text("After"))));
    expect(editor.state.selection.$from.parent.textContent).toBe("After");
    expect(editor.state.selection.$from.parentOffset).toBe(0);
    expectOneUndoStep(editor, before);
  });

  it("removes a chip", () => {
    const editor = makeEditor(doc(paragraph(text("See "), makeExternalReferenceNode(attrs))));

    editor.commands.removeReference({ pos: positionOf(editor, "externalReference") });

    expect(editor.getJSON()).toEqual(doc(paragraph(text("See "))));
  });
});

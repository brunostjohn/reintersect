// @vitest-environment jsdom

import type { Editor, JSONContent } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { AllSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import {
  createStoryEditor,
  pasteHtml,
  Y_SYNC_META,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { StoryTitleField, selectStoryField } from "./titleField.ts";

const inline = (text: string): Array<JSONContent> => (text === "" ? [] : [{ type: "text", text }]);

const title = (text: string): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji: "🚀" },
  content: inline(text),
});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: inline(text) });

const region = (kind: "now" | "history"): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { kind },
});

const STORY: JSONContent = {
  type: "doc",
  content: [
    title("Launch"),
    paragraph("Body"),
    paragraph("More"),
    region("history"),
    paragraph("Earlier"),
  ],
};

const TITLE_END = 8;

const BODY_START = 9;

const BODY_END = 19;

const editors: Editor[] = [];

const editorAt = (from: number, to = from) => {
  const editor = createStoryEditor({ content: STORY, extensions: [StoryTitleField] });

  editors.push(editor);
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)),
  );

  return editor;
};

const titleText = (editor: Editor) => editor.state.doc.child(0).textContent;

const run = (editor: Editor, build: (tr: Transaction) => Transaction) => {
  editor.view.dispatch(build(editor.state.tr));
};

afterEach(() => {
  for (const editor of editors.splice(0)) {
    editor.destroy();
  }
});

describe("select all", () => {
  it("selects only the title from inside the title", () => {
    const editor = editorAt(3);

    selectStoryField(editor.state, editor.view.dispatch);

    expect([editor.state.selection.from, editor.state.selection.to]).toEqual([1, TITLE_END - 1]);
  });

  it("selects only the visible body from inside the body", () => {
    const editor = editorAt(BODY_START + 2);

    selectStoryField(editor.state, editor.view.dispatch);

    expect([editor.state.selection.from, editor.state.selection.to]).toEqual([
      BODY_START,
      BODY_END,
    ]);
  });

  it("turns a whole-document selection into the field the caret was in", () => {
    const editor = editorAt(BODY_START + 1);

    run(editor, (tr) => tr.setSelection(new AllSelection(tr.doc)));

    expect(editor.state.selection).toBeInstanceOf(TextSelection);
    expect([editor.state.selection.from, editor.state.selection.to]).toEqual([
      BODY_START,
      BODY_END,
    ]);
  });

  it("keeps the title when the body is selected and deleted", () => {
    const editor = editorAt(BODY_START + 1);

    selectStoryField(editor.state, editor.view.dispatch);
    run(editor, (tr) => tr.deleteSelection());

    expect(titleText(editor)).toBe("Launch");
    expect(editor.state.doc.child(1).textContent).toBe("");
  });
});

describe("title protection", () => {
  it("refuses a body edit that merges the first block into the title", () => {
    const editor = editorAt(BODY_START);

    run(editor, (tr) => tr.join(TITLE_END));

    expect(titleText(editor)).toBe("Launch");
    expect(editor.state.doc.child(1).textContent).toBe("Body");
  });

  it("refuses a body edit that deletes into the title", () => {
    const editor = editorAt(BODY_START);

    run(editor, (tr) => tr.delete(2, BODY_START + 2));

    expect(titleText(editor)).toBe("Launch");
  });

  it("lets the title change while the caret is in it", () => {
    const editor = editorAt(1, TITLE_END - 1);

    run(editor, (tr) => tr.insertText("Ship"));

    expect(titleText(editor)).toBe("Ship");
  });

  it("lets the emoji change from the body", () => {
    const editor = editorAt(BODY_START);

    run(editor, (tr) => tr.setNodeAttribute(0, "emoji", "🧭"));

    expect(editor.state.doc.child(0).attrs.emoji).toBe("🧭");
  });

  it("lets collaborators change the title", () => {
    const editor = editorAt(BODY_START);

    run(editor, (tr) => tr.insertText("New ", 1).setMeta(Y_SYNC_META, { isChangeOrigin: true }));

    expect(titleText(editor)).toBe("New Launch");
  });
});

describe("selections stay in one field", () => {
  it("keeps a drag that started in the body out of the title", () => {
    const editor = editorAt(BODY_START + 2);

    run(editor, (tr) => tr.setSelection(TextSelection.create(tr.doc, BODY_START + 2, 3)));

    expect([editor.state.selection.anchor, editor.state.selection.head]).toEqual([
      BODY_START + 2,
      BODY_START,
    ]);
  });

  it("keeps a drag that started in the title inside it", () => {
    const editor = editorAt(3);

    run(editor, (tr) => tr.setSelection(TextSelection.create(tr.doc, 3, BODY_START + 2)));

    expect([editor.state.selection.anchor, editor.state.selection.head]).toEqual([
      3,
      TITLE_END - 1,
    ]);
  });
});

describe("pasting into the title", () => {
  it("pastes blocks as one line of plain text", () => {
    const editor = editorAt(TITLE_END - 1);

    pasteHtml({ editor, html: "<p>One</p><p>Two</p>" });

    expect(titleText(editor)).toBe("LaunchOne Two");
    expect(editor.state.doc.child(1).textContent).toBe("Body");
  });
});

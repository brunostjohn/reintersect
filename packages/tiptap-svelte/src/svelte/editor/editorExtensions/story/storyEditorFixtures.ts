import type { Extensions, JSONContent } from "@tiptap/core";
import type { Node, Slice } from "@tiptap/pm/model";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import {
  documentNode,
  paragraphNode,
  textNode,
} from "@reintersect/tiptap/isomorphic/contentBuilders";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Editor } from "@tiptap/core";

interface CreateStoryEditorOptions {
  readonly content: JSONContent;
  readonly extensions: Extensions;
}

interface PasteHtmlOptions {
  readonly editor: Editor;
  readonly html: string;
}

export interface LocatedStoryNode {
  readonly id: string;
  readonly type: string;
  readonly pos: number;
}

export const ANCHOR_ID = "abcdefghijklmnopqrstuv";

export const OTHER_ANCHOR_ID = "ABCDEFGHIJKLMNOPQRSTUV";

export const CIRCLE_GATE = "circle:team1";

export const PAIR_GATE = "pair:alice:bob";

export const Y_SYNC_META = "y-sync$";

const KEY_CODES: Readonly<Record<string, number>> = {
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Backspace: 8,
  Delete: 46,
};

export const createStoryEditor = ({ content, extensions }: CreateStoryEditorOptions) =>
  new Editor({
    element: document.createElement("div"),
    content,
    extensions: [...getBaseExtensions({ type: "story" }), ...extensions],
  });

export const storyDocument = (...content: ReadonlyArray<JSONContent>) =>
  documentNode([
    { type: STORY_NODE.title, attrs: { emoji: null }, content: [textNode("Story")] },
    ...content,
  ]);

export const paragraph = (...content: ReadonlyArray<JSONContent>) => paragraphNode(content);

export const hiddenInline = (id = ANCHOR_ID): JSONContent => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const hiddenBlock = (id = ANCHOR_ID): JSONContent => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const privateSection = (gate: string, ...content: ReadonlyArray<JSONContent>) => ({
  type: STORY_NODE.privateSection,
  attrs: { gate },
  content: [...content],
});

export const gateMark = (gate: string) => ({ type: STORY_GATE_MARK, attrs: { gate } });

export const provenanceMark = () => ({
  type: "provenance",
  attrs: { sources: [{ kind: "post", ref: "post-1", quote: "shipped on Friday" }] },
});

export const anchorsIn = (content: Pick<Node, "descendants">) => {
  const anchors: LocatedStoryNode[] = [];

  content.descendants((node, pos) => {
    if (node.type.name === STORY_NODE.hiddenBlock || node.type.name === STORY_NODE.hiddenInline) {
      anchors.push({ id: node.attrs[STORY_ANCHOR_ID_ATTR], type: node.type.name, pos });
    }
  });

  return anchors;
};

export const pressKey = (editor: Editor, key: string) => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    keyCode: KEY_CODES[key] ?? 0,
  });

  editor.view.dom.dispatchEvent(event);

  return event;
};

export const cutHtml = (editor: Editor) => {
  const formats = new Map<string, string>();
  const event = new Event("cut", { bubbles: true, cancelable: true });

  Object.defineProperty(event, "clipboardData", {
    value: {
      clearData: () => formats.clear(),
      setData: (type: string, value: string) => formats.set(type, value),
    },
  });
  editor.view.dom.dispatchEvent(event);

  return formats.get("text/html") ?? "";
};

export const dragSlice = (editor: Editor, slice: Slice) => {
  editor.view.someProp("transformCopied", (transform) => {
    transform(slice, editor.view);
  });
  editor.view.someProp("transformPasted", (transform) => {
    transform(slice, editor.view, false);
  });
};

export const pasteHtml = ({ editor, html }: PasteHtmlOptions) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  const formats: Readonly<Record<string, string>> = { "text/html": html, "text/plain": "" };

  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => formats[type] ?? "", files: [], types: ["text/html"] },
  });
  editor.view.dom.dispatchEvent(event);
};

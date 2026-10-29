// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import type {
  AnchorHighlightController,
  AnchorHighlightOptions,
} from "#svelte/staticRenderer/anchorHighlights.ts";
import { createTextAnchor, getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { STORY_FRAGMENT } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Editor, getSchema } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { TextSelection } from "@tiptap/pm/state";
import { prosemirrorJSONToYXmlFragment, ySyncPluginKey } from "@tiptap/y-tiptap";
import { Option } from "effect";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import * as Y from "yjs";
import {
  createStoryEditor,
  hiddenInline,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { ANCHOR_HIGHLIGHT_FLASH_MS } from "#svelte/staticRenderer/anchorHighlights.ts";
import { createEditorAnchorController } from "./editorAnchorController.ts";
import { storyPassageAnchorFromSelection } from "./passageAnchor.ts";
import {
  PASSAGE_ANCHOR_ACTIVE_CLASS,
  PASSAGE_ANCHOR_CLASS,
  PASSAGE_ANCHOR_FLASH_CLASS,
  PASSAGE_ANCHOR_KEY_ATTRIBUTE,
  PassageAnchors,
} from "./passageAnchorState.ts";
import {
  LAUNCH_BLOCK_ID,
  LAUNCH_DATE_ENTRY,
  LAUNCH_TEXT,
  passageAnchorIn,
  passageBlock,
  REVIEW_BLOCK_ID,
  REVIEW_TEXT,
  ROLLBACK_ENTRY,
} from "./passageReactionsFixtures.ts";

const editors: Editor[] = [];
const controllers: AnchorHighlightController[] = [];

const createEditor = (...blocks: ReadonlyArray<JSONContent>) => {
  const editor = createStoryEditor({
    content: storyDocument(...blocks),
    extensions: [PassageAnchors],
  });

  editors.push(editor);

  return editor;
};

const createUnmountedEditor = () => {
  const editor = new Editor({
    element: null,
    content: storyDocument(passageBlock(LAUNCH_BLOCK_ID, textNode(LAUNCH_TEXT))),
    extensions: [...getBaseExtensions({ type: "story" }), PassageAnchors],
  });

  editors.push(editor);

  return editor;
};

const launchEditor = () =>
  createEditor(
    passageBlock(LAUNCH_BLOCK_ID, textNode(LAUNCH_TEXT)),
    passageBlock(REVIEW_BLOCK_ID, textNode(REVIEW_TEXT)),
  );

const createController = (editor: Editor, options: AnchorHighlightOptions = {}) => {
  const controller = createEditorAnchorController({ ...options, editor });

  controllers.push(controller);

  return controller;
};

const createCollaborativeEditor = async () => {
  const extensions = getBaseExtensions({ type: "story" });
  const ydoc = new Y.Doc();

  prosemirrorJSONToYXmlFragment(
    getSchema(extensions),
    storyDocument(passageBlock(LAUNCH_BLOCK_ID, textNode(LAUNCH_TEXT))),
    ydoc.getXmlFragment(STORY_FRAGMENT),
  );

  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...extensions,
      PassageAnchors,
      Collaboration.configure({ document: ydoc, field: STORY_FRAGMENT }),
    ],
  });

  editors.push(editor);
  await vi.waitFor(() =>
    expect(ySyncPluginKey.getState(editor.state)?.binding?.mapping.size).toBeGreaterThan(0),
  );

  return { editor, ydoc };
};

const flushNotices = () => Promise.resolve();

const passageElements = (editor: Editor, key: string) =>
  Array.from(editor.view.dom.querySelectorAll(`.${PASSAGE_ANCHOR_CLASS}`)).filter(
    (element) => element.getAttribute(PASSAGE_ANCHOR_KEY_ATTRIBUTE) === key,
  );

const decoratedText = (editor: Editor, key: string) =>
  passageElements(editor, key)
    .map((element) => element.textContent)
    .join("");

const textBefore = (element: Element) => {
  const range = element.ownerDocument.createRange();

  range.setStart(element.closest("p") ?? element, 0);
  range.setEndBefore(element);

  return range.toString();
};

const textPosition = (editor: Editor, needle: string) => {
  const positions: number[] = [];

  editor.state.doc.descendants((node, pos) => {
    const text = node.text ?? "";
    if (node.isText && text.includes(needle)) positions.push(pos + text.indexOf(needle));
  });

  return positions[0] ?? -1;
};

const blockBounds = (editor: Editor, blockId: string) => {
  const bounds: Array<{ from: number; to: number }> = [];

  editor.state.doc.forEach((node, offset) => {
    if (node.attrs.blockId === blockId) bounds.push({ from: offset, to: offset + node.nodeSize });
  });

  return bounds[0] ?? { from: -1, to: -1 };
};

const stubClientRects = (rectsOf: (element: Element) => ReadonlyArray<DOMRect>) => {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "getClientRects");

  Object.defineProperty(Element.prototype, "getClientRects", {
    configurable: true,
    value(this: Element) {
      return rectsOf(this);
    },
  });
  onTestFinished(() => {
    if (original !== undefined)
      Object.defineProperty(Element.prototype, "getClientRects", original);
  });
};

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.destroy();
  for (const editor of editors.splice(0)) editor.destroy();
  vi.useRealTimers();
});

describe("createEditorAnchorController", () => {
  it("decorates resolvable passages and reports them in entry order", async () => {
    const onResolvedChange = vi.fn();
    const editor = launchEditor();
    const controller = createController(editor, { onResolvedChange });

    controller.setEntries([LAUNCH_DATE_ENTRY, ROLLBACK_ENTRY]);

    expect(controller.resolved.map(({ key }) => key)).toEqual(["launch-date", "rollback"]);
    expect(controller.resolved.map(({ range }) => range.toString())).toEqual([
      "ships Friday",
      "rollback plan",
    ]);
    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");
    expect(decoratedText(editor, "rollback")).toBe("rollback plan");

    await flushNotices();

    expect(onResolvedChange).toHaveBeenCalledTimes(1);
    expect(onResolvedChange.mock.calls[0]?.[0]).toBe(controller.resolved);
  });

  it("leaves entries without a story block unresolved", () => {
    const editor = launchEditor();
    const controller = createController(editor);

    controller.setEntries([
      { key: "plain", anchor: createTextAnchor({ text: `${LAUNCH_TEXT}\n`, start: 4, end: 10 }) },
      {
        key: "elsewhere",
        anchor: passageAnchorIn({ blockId: "block-gone", text: LAUNCH_TEXT, exact: "ships" }),
      },
      { key: "missing", anchor: { ...LAUNCH_DATE_ENTRY.anchor, exact: "beta waitlist" } },
    ]);

    expect(controller.resolved).toEqual([]);
    expect(editor.view.dom.querySelector(`.${PASSAGE_ANCHOR_CLASS}`)).toBeNull();
  });

  it("moves a passage with text typed before it", async () => {
    const onResolvedChange = vi.fn();
    const editor = launchEditor();
    const controller = createController(editor, { onResolvedChange });

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    await flushNotices();
    editor.view.dispatch(
      editor.state.tr.insertText("Update: ", textPosition(editor, "The mobile")),
    );

    const [element] = passageElements(editor, "launch-date");

    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");
    expect(element === undefined ? "" : textBefore(element)).toBe("Update: The mobile launch ");
    expect(controller.resolved[0]?.range.toString()).toBe("ships Friday");

    await flushNotices();

    expect(onResolvedChange).toHaveBeenCalledTimes(2);
  });

  it("keeps a mapped passage in place instead of re-resolving it", () => {
    const text = "ships Friday";
    const editor = createEditor(passageBlock(LAUNCH_BLOCK_ID, textNode(text)));
    const controller = createController(editor);

    controller.setEntries([
      { key: "day", anchor: passageAnchorIn({ blockId: LAUNCH_BLOCK_ID, text, exact: "Friday" }) },
    ]);
    editor.view.dispatch(editor.state.tr.insertText("Friday ", textPosition(editor, "ships")));

    const [element] = passageElements(editor, "day");

    expect(decoratedText(editor, "day")).toBe("Friday");
    expect(element === undefined ? "" : textBefore(element)).toBe("Friday ships ");
  });

  it("re-resolves a passage when an edit inside it changes the text", () => {
    const text = "Friday standup, then the Friday launch.";
    const editor = createEditor(passageBlock(LAUNCH_BLOCK_ID, textNode(text)));
    const controller = createController(editor);

    controller.setEntries([
      { key: "day", anchor: passageAnchorIn({ blockId: LAUNCH_BLOCK_ID, text, exact: "Friday" }) },
    ]);
    editor.view.dispatch(editor.state.tr.insertText("X", textPosition(editor, "day standup")));

    const [element] = passageElements(editor, "day");

    expect(decoratedText(editor, "day")).toBe("Friday");
    expect(element === undefined ? "" : textBefore(element)).toBe("FriXday standup, then the ");
  });

  it("re-resolves a passage whose case changed through the normalized match", () => {
    const editor = launchEditor();
    const controller = createController(editor);
    const capital = textPosition(editor, "Friday");

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    editor.view.dispatch(editor.state.tr.insertText("f", capital, capital + 1));

    expect(decoratedText(editor, "launch-date")).toBe("ships friday");
    expect(controller.resolved.map(({ key }) => key)).toEqual(["launch-date"]);
  });

  it("reports a deleted passage as unresolved", async () => {
    const onResolvedChange = vi.fn();
    const editor = launchEditor();
    const controller = createController(editor, { onResolvedChange });
    const start = textPosition(editor, "ships Friday");

    controller.setEntries([LAUNCH_DATE_ENTRY, ROLLBACK_ENTRY]);
    await flushNotices();
    editor.view.dispatch(editor.state.tr.delete(start, start + "ships Friday".length));
    await flushNotices();

    expect(controller.resolved.map(({ key }) => key)).toEqual(["rollback"]);
    expect(passageElements(editor, "launch-date")).toEqual([]);
    expect(onResolvedChange).toHaveBeenLastCalledWith(controller.resolved);
  });

  it("follows its block by id when an earlier block is removed", () => {
    const editor = launchEditor();
    const controller = createController(editor);
    const launch = blockBounds(editor, LAUNCH_BLOCK_ID);

    controller.setEntries([ROLLBACK_ENTRY]);
    editor.view.dispatch(editor.state.tr.delete(launch.from, launch.to));

    expect(decoratedText(editor, "rollback")).toBe("rollback plan");
  });

  it("reports a layout change when an edit leaves every passage in place", async () => {
    const onResolvedChange = vi.fn();
    const onLayoutChange = vi.fn();
    const editor = launchEditor();
    const controller = createController(editor, { onResolvedChange, onLayoutChange });
    const review = blockBounds(editor, REVIEW_BLOCK_ID);

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    await flushNotices();
    editor.view.dispatch(editor.state.tr.insertText(" Today.", review.to - 1));
    await flushNotices();

    expect(onResolvedChange).toHaveBeenCalledTimes(1);
    expect(onLayoutChange).toHaveBeenCalledTimes(1);
  });

  it("skips hidden anchors inside a passage", () => {
    const editor = createEditor(
      passageBlock(LAUNCH_BLOCK_ID, textNode("It ships "), hiddenInline(), textNode("Friday.")),
    );
    const controller = createController(editor);

    controller.setEntries([
      {
        key: "date",
        anchor: passageAnchorIn({
          blockId: LAUNCH_BLOCK_ID,
          text: "It ships Friday.",
          exact: "ships Friday",
        }),
      },
    ]);

    const hidden = editor.view.dom.querySelector('[data-type="hiddenInline"]');

    expect(decoratedText(editor, "date")).toBe("ships Friday");
    expect(passageElements(editor, "date")).toHaveLength(2);
    expect(hidden?.closest(`.${PASSAGE_ANCHOR_CLASS}`)).toBeNull();
  });

  it("toggles the active and flash classes without touching other passages", () => {
    const editor = launchEditor();
    const controller = createController(editor);
    const classesOf = (key: string) =>
      passageElements(editor, key).flatMap((element) => Array.from(element.classList));

    controller.setEntries([LAUNCH_DATE_ENTRY, ROLLBACK_ENTRY]);
    controller.setActive("launch-date");

    expect(classesOf("launch-date")).toContain(PASSAGE_ANCHOR_ACTIVE_CLASS);
    expect(classesOf("rollback")).not.toContain(PASSAGE_ANCHOR_ACTIVE_CLASS);

    controller.setActive(null);

    expect(classesOf("launch-date")).not.toContain(PASSAGE_ANCHOR_ACTIVE_CLASS);

    vi.useFakeTimers();
    controller.flash("rollback");

    expect(classesOf("rollback")).toContain(PASSAGE_ANCHOR_FLASH_CLASS);

    vi.advanceTimersByTime(ANCHOR_HIGHLIGHT_FLASH_MS);

    expect(classesOf("rollback")).not.toContain(PASSAGE_ANCHOR_FLASH_CLASS);
    expect(classesOf("rollback")).toContain(PASSAGE_ANCHOR_CLASS);
  });

  it("hit-tests and measures the decoration elements", () => {
    const rect = new DOMRect(10, 20, 80, 16);

    stubClientRects((element) =>
      element.getAttribute(PASSAGE_ANCHOR_KEY_ATTRIBUTE) === "launch-date"
        ? [rect, new DOMRect(90, 20, 0, 16)]
        : [],
    );

    const editor = launchEditor();
    const controller = createController(editor);

    controller.setEntries([LAUNCH_DATE_ENTRY, ROLLBACK_ENTRY]);

    expect(controller.rectsFor("launch-date")).toEqual([rect]);
    expect(controller.rectsFor("rollback")).toEqual([]);
    expect(controller.rectsFor("unknown")).toEqual([]);
    expect(controller.hitTest(40, 28)).toBe("launch-date");
    expect(controller.hitTest(200, 28)).toBeNull();
  });

  it("resolves an anchor taken from an editor selection", () => {
    const editor = launchEditor();
    const controller = createController(editor);
    const start = textPosition(editor, "QA signs off");
    const anchor = storyPassageAnchorFromSelection({
      state: editor.state,
      selection: TextSelection.create(editor.state.doc, start, start + "QA signs off".length),
    });

    controller.setEntries(
      Option.toArray(Option.map(anchor, (passage) => ({ key: "qa", anchor: passage }))),
    );

    expect(decoratedText(editor, "qa")).toBe("QA signs off");
  });

  it("clears its decorations on destroy without reconfiguring the editor", () => {
    const editor = launchEditor();
    const { plugins } = editor.state;
    const controller = createController(editor);

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    controller.destroy();

    expect(editor.view.dom.querySelector(`.${PASSAGE_ANCHOR_CLASS}`)).toBeNull();
    expect(editor.state.plugins).toBe(plugins);
    expect(controller.resolved).toEqual([]);
  });

  it("attaches when an editor created before it mounts", async () => {
    const onResolvedChange = vi.fn();
    const editor = createUnmountedEditor();
    const controller = createController(editor, { onResolvedChange });

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    controller.setActive("launch-date");

    expect(controller.resolved).toEqual([]);

    editor.mount(document.createElement("div"));

    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");
    expect(
      passageElements(editor, "launch-date").flatMap((element) => Array.from(element.classList)),
    ).toContain(PASSAGE_ANCHOR_ACTIVE_CLASS);

    await flushNotices();

    expect(onResolvedChange).toHaveBeenCalledTimes(1);
  });

  it("keeps its passages across an unmount and a remount", () => {
    const editor = launchEditor();
    const controller = createController(editor);

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    editor.unmount();

    expect(controller.resolved).toEqual([]);

    editor.mount(document.createElement("div"));

    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");
    expect(controller.resolved.map(({ key }) => key)).toEqual(["launch-date"]);
  });

  it("never writes to the document or its Yjs fragment", async () => {
    const { editor, ydoc } = await createCollaborativeEditor();
    const updates = vi.fn();
    const { doc } = editor.state;

    ydoc.on("update", updates);

    const controller = createController(editor);

    controller.setEntries([LAUNCH_DATE_ENTRY]);
    controller.setActive("launch-date");
    controller.flash("launch-date");
    controller.setPreview(null);
    await flushNotices();

    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");

    controller.destroy();

    expect(updates).not.toHaveBeenCalled();
    expect(editor.state.doc).toBe(doc);
  });

  it("follows a passage through a remote Yjs edit to its block", async () => {
    const { editor, ydoc } = await createCollaborativeEditor();
    const remote = new Y.Doc();
    const controller = createController(editor);

    Y.applyUpdate(remote, Y.encodeStateAsUpdate(ydoc));
    controller.setEntries([LAUNCH_DATE_ENTRY]);

    const paragraph = remote.getXmlFragment(STORY_FRAGMENT).get(1);
    const text = paragraph instanceof Y.XmlElement ? paragraph.get(0) : null;

    if (text instanceof Y.XmlText) text.insert(0, "Remote ");
    Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(remote));

    await vi.waitFor(() => expect(editor.getText()).toContain("Remote The mobile launch"));

    const [element] = passageElements(editor, "launch-date");

    expect(decoratedText(editor, "launch-date")).toBe("ships Friday");
    expect(element === undefined ? "" : textBefore(element)).toBe("Remote The mobile launch ");
  });
});

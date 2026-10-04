// @vitest-environment jsdom

import type { JSONContent } from "@tiptap/core";
import type { MentionPinnedItem, MentionPinnedItems } from "./pinnedItems.ts";
import type { MentionAdapter } from "./searchContext.ts";
import { REINTERSECT_MENTION_ID, reintersectMentionNode } from "@reintersect/tiptap/isomorphic";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { Editor, findChildren } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCommentsPreset } from "#svelte/editor/presets/comments.ts";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );
    const { default: ReintersectMarkAvatar } = await import(
      "#svelte/nodes/mention/cards/ReintersectMarkAvatarStub.test.svelte"
    );
    const { default: BlobatarAvatar } = await import(
      "#svelte/nodes/mention/BlobatarAvatarStub.test.svelte"
    );
    const { default: Primitive } = await import(
      "#svelte/nodes/externalReference/Primitive.test.svelte"
    );

    return {
      ...(await referenceUiStub(() => false)),
      BlobatarAvatar,
      ReintersectMark: ReintersectMarkAvatar,
      ReintersectMarkAvatar,
      Timestamp: Primitive,
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/BlobatarAvatar", async () => ({
  default: (await uiStubs()).BlobatarAvatar,
}));
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/ReintersectMark", async () => ({
  default: (await uiStubs()).ReintersectMark,
}));
vi.mock("@reintersect/ui/components/ReintersectMarkAvatar", async () => ({
  default: (await uiStubs()).ReintersectMarkAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Timestamp", async () => ({
  default: (await uiStubs()).Timestamp,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);
vi.mock("#svelte/nodes/codeBlock/CodeBlockShell.svelte", async () => ({
  default: (await import("#svelte/nodes/codeBlock/CodeBlockShellStub.test.svelte")).default,
}));

const MENTION_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/mention-adapter");
const PINNED_ITEMS_KEY = Symbol.for("@reintersect/tiptap/mention-pinned-items");

const REINTERSECT: MentionPinnedItem = {
  id: REINTERSECT_MENTION_ID,
  type: "reintersect",
  text: "Reintersect",
  keywords: ["rei", "reintersect"],
};

const HELPER: MentionPinnedItem = {
  id: "member-helper",
  type: "person",
  text: "Helper",
  keywords: [],
};

const UNUSABLE_PINNED: ReadonlyArray<readonly [string, MentionPinnedItems | undefined]> = [
  ["no pinned items", undefined],
  ["an empty pinned list", { items: [] }],
  ["only another pinned type", { items: [HELPER] }],
];

const SHIELDED_BLOCKS: ReadonlyArray<readonly [string, JSONContent]> = [
  ["a code block", { type: "codeBlock", attrs: { language: null } }],
  ["a quote", { type: "quote", content: [{ type: "paragraph" }] }],
  ["a blockquote", { type: "blockquote", content: [{ type: "paragraph" }] }],
];

const adapter: MentionAdapter = {
  getDefaultItems: () => ({ items: [], loading: false }),
  search: () => Promise.resolve([]),
};

interface CreateEditorOptions {
  readonly pinned?: MentionPinnedItems;
  readonly content?: JSONContent;
}

const editors: Editor[] = [];

const pinnedReintersect = () => {
  const onInserted = vi.fn<NonNullable<MentionPinnedItems["onInserted"]>>();

  return { pinned: { items: [REINTERSECT], onInserted }, onInserted };
};

const createEditor = ({ pinned, content }: CreateEditorOptions = {}) => {
  const element = document.createElement("div");
  const contexts = new Map<unknown, unknown>([
    [MENTION_ADAPTER_KEY, adapter],
    [ZERO_CONTEXT_KEY, { context: { memberId: "member-self" } }],
    ...(pinned ? [[PINNED_ITEMS_KEY, pinned] as const] : []),
  ]);

  document.body.appendChild(element);

  const editor = new Editor({
    element,
    content: content ?? "<p></p>",
    extensions: getCommentsPreset({ contexts, allowUploads: false }),
  });

  editors.push(editor);

  return editor;
};

const typeText = (editor: Editor, text: string) => {
  for (const character of text) {
    const { from, to } = editor.state.selection;
    const handled = editor.view.someProp("handleTextInput", (handleTextInput) =>
      handleTextInput(editor.view, from, to, character, () =>
        editor.state.tr.insertText(character, from, to),
      ),
    );

    if (!handled) editor.view.dispatch(editor.state.tr.insertText(character, from, to));
  }
};

const pressKey = (editor: Editor, key: string) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
  );
};

const createPasteEvent = (text: string) => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? text : "") },
  });

  return event as ClipboardEvent;
};

const placeCursor = (editor: Editor, position: number) => {
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, position)),
  );
};

const paragraphContent = (editor: Editor) => editor.getJSON().content?.[0]?.content;

const mentionCount = (editor: Editor) =>
  findChildren(editor.state.doc, (node) => node.type.name === "mention").length;

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
});

describe("typed Reintersect mention", () => {
  it("converts @reintersect and a space into the mention and reports a typed insertion", () => {
    const { pinned, onInserted } = pinnedReintersect();
    const editor = createEditor({ pinned });

    typeText(editor, "@reintersect ");

    expect(paragraphContent(editor)).toEqual([
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
    expect(onInserted).toHaveBeenCalledTimes(1);
    expect(onInserted).toHaveBeenCalledWith(REINTERSECT, "typed");
  });

  it("matches without regard to case", () => {
    const editor = createEditor(pinnedReintersect());

    typeText(editor, "@ReIntersect ");

    expect(paragraphContent(editor)).toEqual([
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
  });

  it("keeps the text and whitespace before the mention", () => {
    const editor = createEditor(pinnedReintersect());

    typeText(editor, "hello @reintersect ");

    expect(paragraphContent(editor)).toEqual([
      { type: "text", text: "hello " },
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
  });

  it.each(["@reintersectx ", "foo@reintersect "])("leaves %j as text", (text) => {
    const { pinned, onInserted } = pinnedReintersect();
    const editor = createEditor({ pinned });

    typeText(editor, text);

    expect(paragraphContent(editor)).toEqual([{ type: "text", text }]);
    expect(onInserted).not.toHaveBeenCalled();
  });

  it.each(UNUSABLE_PINNED)("does nothing with %s", (_label, pinned) => {
    const editor = createEditor({ pinned });

    typeText(editor, "@reintersect ");

    expect(paragraphContent(editor)).toEqual([{ type: "text", text: "@reintersect " }]);
  });

  it("reads the pinned items when the space is typed", () => {
    const onInserted = vi.fn<NonNullable<MentionPinnedItems["onInserted"]>>();
    const available: { current: readonly MentionPinnedItem[] } = { current: [] };
    const editor = createEditor({
      pinned: {
        get items() {
          return available.current;
        },
        onInserted,
      },
    });

    typeText(editor, "@reintersect ");
    available.current = [REINTERSECT];
    typeText(editor, "@reintersect ");

    expect(paragraphContent(editor)).toEqual([
      { type: "text", text: "@reintersect " },
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
    expect(onInserted).toHaveBeenCalledTimes(1);
  });

  it.each(SHIELDED_BLOCKS)("does nothing inside %s", (_label, block) => {
    const { pinned, onInserted } = pinnedReintersect();
    const editor = createEditor({
      pinned,
      content: { type: "doc", content: [block, { type: "paragraph" }] },
    });

    placeCursor(editor, block.type === "codeBlock" ? 1 : 2);
    typeText(editor, "@reintersect ");

    expect(mentionCount(editor)).toBe(0);
    expect(editor.state.doc.textContent).toBe("@reintersect ");
    expect(onInserted).not.toHaveBeenCalled();
  });

  it("does nothing inside inline code", () => {
    const { pinned, onInserted } = pinnedReintersect();
    const editor = createEditor({
      pinned,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "@reintersect", marks: [{ type: "code" }] }],
          },
        ],
      },
    });

    placeCursor(editor, 13);
    typeText(editor, " ");

    expect(mentionCount(editor)).toBe(0);
    expect(editor.state.doc.textContent).toBe("@reintersect ");
    expect(onInserted).not.toHaveBeenCalled();
  });

  it("restores the typed text when Backspace follows the conversion", () => {
    const editor = createEditor(pinnedReintersect());

    typeText(editor, "@reintersect ");
    pressKey(editor, "Backspace");

    expect(paragraphContent(editor)).toEqual([{ type: "text", text: "@reintersect " }]);
  });

  it("reverts only the conversion on undo", () => {
    const editor = createEditor(pinnedReintersect());

    typeText(editor, "@reintersect ");
    editor.commands.undo();

    expect(paragraphContent(editor)).toEqual([{ type: "text", text: "@reintersect" }]);
  });

  it("leaves pasted text alone", () => {
    const { pinned, onInserted } = pinnedReintersect();
    const editor = createEditor({ pinned });
    const text = "@reintersect ";

    editor.view.pasteText(text, createPasteEvent(text));

    expect(mentionCount(editor)).toBe(0);
    expect(editor.state.doc.textContent.trim()).toBe("@reintersect");
    expect(onInserted).not.toHaveBeenCalled();
  });
});

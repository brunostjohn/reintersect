// @vitest-environment jsdom

import type { MentionPinnedItem, MentionPinnedItems } from "./pinnedItems.ts";
import type { MentionAdapter } from "./searchContext.ts";
import { REINTERSECT_MENTION_ID, reintersectMentionNode } from "@reintersect/tiptap/isomorphic";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { Editor, findChildren } from "@tiptap/core";
import { flushSync } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
    const { default: CommandPart } = await import(
      "#svelte/nodes/mention/CommandPartStub.test.svelte"
    );

    return {
      ...(await referenceUiStub(() => false)),
      BlobatarAvatar,
      COMPACT_MENU_CONTENT_CLASS: "",
      Command: { Root: CommandPart, List: CommandPart, Item: CommandPart, Empty: CommandPart },
      ReintersectMark: ReintersectMarkAvatar,
      ReintersectMarkAvatar,
      syncShimmerPhase: () => undefined,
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
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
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
vi.mock("#svelte/editor/suggestions/SuggestionScrollArea.svelte", async () => ({
  default: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));

const MENTION_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/mention-adapter");
const PINNED_ITEMS_KEY = Symbol.for("@reintersect/tiptap/mention-pinned-items");
const SUGGESTION_LIST = '[data-testid="mention-suggestion-list"]';

const REINTERSECT: MentionPinnedItem = {
  id: REINTERSECT_MENTION_ID,
  type: "reintersect",
  text: "Reintersect",
  keywords: ["rei", "reintersect"],
};

const adapter: MentionAdapter = {
  getDefaultItems: () => ({ items: [], loading: false }),
  search: () => Promise.resolve([]),
};

const editors: Editor[] = [];

class StubResizeObserver {
  readonly observe = vi.fn();
  readonly unobserve = vi.fn();
  readonly disconnect = vi.fn();
}

const createFocusedEditor = () => {
  const onInserted = vi.fn<NonNullable<MentionPinnedItems["onInserted"]>>();
  const element = document.createElement("div");
  const contexts = new Map<unknown, unknown>([
    [MENTION_ADAPTER_KEY, adapter],
    [ZERO_CONTEXT_KEY, { context: { memberId: "member-self" } }],
    [PINNED_ITEMS_KEY, { items: [REINTERSECT], onInserted }],
  ]);

  document.body.appendChild(element);

  const editor = new Editor({
    element,
    content: "<p></p>",
    editorProps: { attributes: { tabindex: "0" } },
    extensions: getCommentsPreset({ contexts, allowUploads: false }),
  });

  editors.push(editor);
  editor.view.dom.focus();

  return { editor, onInserted };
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

const pressEnter = (editor: Editor) => {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" }),
  );
};

const settleSuggestion = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
};

const paragraphContent = (editor: Editor) => editor.getJSON().content?.[0]?.content;

const mentionCount = (editor: Editor) =>
  findChildren(editor.state.doc, (node) => node.type.name === "mention").length;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", globalThis.ResizeObserver ?? StubResizeObserver);
  Element.prototype.scrollIntoView ??= vi.fn();
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
});

describe("typed Reintersect mention with the suggestion list", () => {
  it("converts once and closes the open suggestion list", async () => {
    const { editor, onInserted } = createFocusedEditor();

    typeText(editor, "@reintersect");
    await settleSuggestion();

    expect(document.querySelector(SUGGESTION_LIST)).not.toBeNull();

    typeText(editor, " ");
    await settleSuggestion();

    expect(mentionCount(editor)).toBe(1);
    expect(paragraphContent(editor)).toEqual([
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
    expect(document.querySelector(SUGGESTION_LIST)).toBeNull();
    expect(onInserted).toHaveBeenCalledTimes(1);
    expect(onInserted).toHaveBeenCalledWith(REINTERSECT, "typed");
  });

  it("still reports a picked insertion when Enter chooses from the list", async () => {
    const { editor, onInserted } = createFocusedEditor();

    typeText(editor, "@rei");
    await settleSuggestion();
    pressEnter(editor);
    await settleSuggestion();

    expect(paragraphContent(editor)).toEqual([
      reintersectMentionNode(),
      { type: "text", text: " " },
    ]);
    expect(onInserted).toHaveBeenCalledTimes(1);
    expect(onInserted).toHaveBeenCalledWith(REINTERSECT, "picked");
  });
});

// @vitest-environment jsdom

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorReferenceStatus } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
import { EditorIdExtension } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BlockEffectHarness from "./BlockEffectHarness.test.svelte";
import { LinkHoverPreview } from "./linkHoverPreview";
import { useSuggestionState } from "./suggestionState.svelte";

const statuses = await vi.hoisted(async () => {
  const { SvelteMap } = await import("svelte/reactivity");

  return new SvelteMap<string, ConnectorReferenceStatus>();
});

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => false);
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

vi.mock("#svelte/nodes/externalReference/Preview.svelte", async () => ({
  default: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
}));

vi.mock("#svelte/nodes/externalReference/useConnectorReference.svelte.ts", () => ({
  useConnectorReference: (attrs: () => ExternalReferenceAttrs) => ({
    get status() {
      return statuses.get(attrs().url) ?? "loading";
    },
  }),
}));

const EDITOR_ID = "link-hover-editor";
const URL = "https://example.com/ready";

const editors: Editor[] = [];

const mounted = async () => {
  vi.runAllTicks();
  await Promise.resolve();
  flushSync();
};

const createEditor = () => {
  const editor = new Editor({
    content: `<p>See <a href="${URL}">the ready page</a> now</p>`,
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      EditorIdExtension.configure({ editorId: EDITOR_ID }),
      LinkHoverPreview.configure({ contexts: new Map() }),
    ],
  });
  editors.push(editor);
  flushSync();

  return editor;
};

const anchorOf = (editor: Editor) =>
  editor.view.dom.querySelector<HTMLAnchorElement>(`a[href="${URL}"]`);

const isOpen = (editor: Editor) => anchorOf(editor)?.hasAttribute("data-reference-link") ?? false;

const pointer = (type: string, x: number, y: number) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerType", { value: "mouse" });

  return event;
};

const hoverLink = (editor: Editor) => {
  anchorOf(editor)?.dispatchEvent(pointer("pointerover", 10, 10));
  anchorOf(editor)?.dispatchEvent(pointer("pointermove", 12, 12));
  vi.advanceTimersByTime(700);
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
  statuses.set(URL, "ready");
});

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  useSuggestionState().detachSuggestion(`${EDITOR_ID}-slashmenu`);
  statuses.clear();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("LinkHoverPreview", () => {
  it("opens the card for a hovered link in the editor", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);

    expect(isOpen(editor)).toBe(true);
  });

  it("closes the card once the hovered link is replaced", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);
    expect(isOpen(editor)).toBe(true);

    editor.commands.setContent("<p>See the ready page now</p>");
    await mounted();

    expect(document.querySelector("[data-reference-link]")).toBeNull();
    expect(anchorOf(editor)).toBeNull();
  });

  it("closes the card when a key is pressed", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);
    editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "a" }));
    flushSync();

    expect(isOpen(editor)).toBe(false);
  });

  it("stays closed while a suggestion menu is open", async () => {
    const editor = createEditor();
    await mounted();
    useSuggestionState().attachSuggestion(`${EDITOR_ID}-slashmenu`, true);
    hoverLink(editor);

    expect(isOpen(editor)).toBe(false);
  });

  it("closes an open card when a suggestion menu opens", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);
    useSuggestionState().attachSuggestion(`${EDITOR_ID}-slashmenu`, true);
    editor.commands.setTextSelection(1);
    await mounted();

    expect(isOpen(editor)).toBe(false);
  });

  it("stays closed while the selection is inside the hovered link", async () => {
    const editor = createEditor();
    await mounted();
    editor.commands.setTextSelection(10);
    hoverLink(editor);

    expect(isOpen(editor)).toBe(false);
  });

  it("closes an open card when the selection moves into the link", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);
    editor.commands.setTextSelection(10);
    await mounted();

    expect(isOpen(editor)).toBe(false);
  });

  it("closes an open card when the editor blurs inside a Svelte block effect", async () => {
    const editor = createEditor();
    await mounted();
    hoverLink(editor);
    editor.view.focus();
    useSuggestionState().attachSuggestion(`${EDITOR_ID}-slashmenu`, true);

    const harness = mount(BlockEffectHarness, {
      target: document.body,
      props: {
        run: () => {
          editor.view.dom.blur();
          return true;
        },
      },
    });
    await mounted();
    unmount(harness);

    expect(isOpen(editor)).toBe(false);
  });
});

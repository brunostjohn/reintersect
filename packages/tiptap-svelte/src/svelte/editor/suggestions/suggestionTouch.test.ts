// @vitest-environment jsdom

import type { EmojiItem } from "@tiptap/extension-emoji";
import type { EmojiSuggestionItem } from "#svelte/editor/suggestions/emoji/emojiSuggestionItems.ts";
import Circle from "@lucide/svelte/icons/circle";
import { EditorIdExtension } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EmojiList from "#svelte/editor/suggestions/emoji/EmojiList.svelte";
import SlashMenu from "#svelte/editor/suggestions/slashMenu/SlashMenu.svelte";
import Suggestion from "#svelte/nodes/mention/Suggestion.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Command: (await import("bits-ui")).Command,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    COMPACT_MENU_CONTENT_CLASS: "",
    syncShimmerPhase: () => undefined,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());

vi.mock("#svelte/editor/suggestions/emoji/suggestion", () => ({
  emojiFrecency: {
    sort: ({ items }: { items: unknown[] }) => items,
    save: vi.fn(),
  },
}));

const mounted: Array<ReturnType<typeof mount>> = [];
const editors: Editor[] = [];
const originalScrollIntoView = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  "scrollIntoView",
);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  if (originalScrollIntoView) {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollIntoView);
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
  vi.unstubAllGlobals();
});

const createEditor = () => {
  const editor = new Editor({ extensions: [StarterKit, EditorIdExtension] });
  editors.push(editor);
  return editor;
};

const standardItem = (item: EmojiItem): EmojiSuggestionItem => ({ kind: "standard", item });

const touchEvent = (type: string) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "pointerType", { value: "touch" });
  return event;
};

const getItem = (selector: string) => {
  const item = document.querySelector<HTMLElement>(selector);
  if (!item) throw new Error(`Missing suggestion: ${selector}`);
  return item;
};

describe("suggestion touch interaction", () => {
  it("scrolls the keyboard-selected emoji into view before committing it", async () => {
    const command = vi.fn();
    const editor = createEditor();
    const component = mount(EmojiList, {
      target: document.body,
      props: {
        command,
        query: "",
        range: { from: 0, to: 0 },
        editor,
        items: [
          standardItem({ name: "smile", shortcodes: ["smile"], tags: [], emoji: "😄" }),
          standardItem({ name: "heart", shortcodes: ["heart"], tags: [], emoji: "❤️" }),
        ],
      },
    });
    mounted.push(component);
    await tick();
    const heart = getItem('[role="option"][data-value="heart"]');
    const smile = getItem('[role="option"][data-value="smile"]');
    const heartScroll = vi.spyOn(heart, "scrollIntoView");
    const smileScroll = vi.spyOn(smile, "scrollIntoView");
    const keyDown = (key: string) =>
      component.onKeyDown({
        view: editor.view,
        range: { from: 1, to: 2 },
        event: new KeyboardEvent("keydown", { key, code: key, cancelable: true }),
      });

    expect(keyDown("ArrowDown")).toBe(true);
    await tick();
    expect(heart.getAttribute("aria-selected")).toBe("true");
    expect(heartScroll).toHaveBeenCalledWith({ block: "nearest" });
    expect(heartScroll.mock.contexts.at(-1)).toBe(heart);
    expect(command).not.toHaveBeenCalled();

    expect(keyDown("ArrowUp")).toBe(true);
    await tick();
    expect(smile.getAttribute("aria-selected")).toBe("true");
    expect(smileScroll).toHaveBeenCalledWith({ block: "nearest" });
    expect(smileScroll.mock.contexts.at(-1)).toBe(smile);
    keyDown("Enter");
    expect(command).toHaveBeenCalledExactlyOnceWith({ name: "smile" });
  });

  it("scrolls slash-menu keyboard selection into view without running its command", async () => {
    const command = vi.fn();
    const editor = createEditor();
    const component = mount(SlashMenu, {
      target: document.body,
      props: {
        editor,
        range: { from: 1, to: 2 },
        menuLabel: "Formatting",
        onNoResultsSelect: vi.fn(),
        items: ["Heading", "Quote"].map((title) => ({
          title,
          description: "",
          alias: [],
          icon: Circle,
          command,
        })),
      },
    });
    mounted.push(component);
    await tick();
    const quote = getItem('[role="menuitem"]:last-child');
    const scroll = vi.spyOn(quote, "scrollIntoView");

    expect(
      component.onKeyDown({
        view: editor.view,
        range: { from: 1, to: 2 },
        event: new KeyboardEvent("keydown", {
          key: "ArrowDown",
          code: "ArrowDown",
          cancelable: true,
        }),
      }),
    ).toBe(true);
    await tick();
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    expect(scroll.mock.contexts.at(-1)).toBe(quote);
    expect(command).not.toHaveBeenCalled();
  });

  it("allows emoji touch gestures and selects only after a completed tap", () => {
    const command = vi.fn();
    mounted.push(
      mount(EmojiList, {
        target: document.body,
        props: {
          command,
          query: "",
          range: { from: 0, to: 0 },
          editor: createEditor(),
          items: [standardItem({ name: "smile", shortcodes: ["smile"], tags: [], emoji: "😄" })],
        },
      }),
    );
    flushSync();
    const item = getItem('[role="option"]');
    const touch = touchEvent("pointerdown");
    item.dispatchEvent(touch);
    expect(touch.defaultPrevented).toBe(false);
    expect(command).not.toHaveBeenCalled();
    item.click();
    expect(command).toHaveBeenCalledExactlyOnceWith({ name: "smile" });
  });

  it("allows a slash-menu scroll gesture without selecting, then selects once on click", () => {
    const command = vi.fn();
    const editor = createEditor();
    const range = { from: 1, to: 2 };
    mounted.push(
      mount(SlashMenu, {
        target: document.body,
        props: {
          editor,
          range,
          menuLabel: "Formatting",
          onNoResultsSelect: vi.fn(),
          items: [{ title: "Heading", description: "", alias: [], icon: Circle, command }],
        },
      }),
    );
    flushSync();
    const item = getItem('[role="menuitem"]');

    for (const type of ["pointerdown", "pointermove", "pointercancel"]) {
      const event = touchEvent(type);
      item.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(command).not.toHaveBeenCalled();

    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    item.dispatchEvent(mouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);
    expect(command).not.toHaveBeenCalled();
    item.click();
    expect(command).toHaveBeenCalledExactlyOnceWith({ editor, range });
  });

  it("keeps touch scrolling on mention rows native and commits a tapped mention", () => {
    const command = vi.fn();
    const items = [
      { id: "design", type: "circle", text: "Design", emoji: "🎨" },
      { id: "engineering", type: "circle", text: "Engineering", emoji: "🔧" },
    ];
    mounted.push(
      mount(Suggestion, {
        target: document.body,
        context: new Map([
          [
            Symbol.for("@reintersect/tiptap/mention-adapter"),
            {
              search: vi.fn().mockResolvedValue(items),
              getDefaultItems: () => ({ items, loading: false }),
            },
          ],
        ]),
        props: {
          editor: createEditor(),
          range: { from: 1, to: 2 },
          query: "",
          text: "@",
          items: [],
          decorationNode: null,
          command,
        },
      }),
    );
    flushSync();
    const item = getItem('[data-mention-id="engineering"]');
    const first = getItem('[data-mention-id="design"]');

    for (const type of ["pointerdown", "pointermove", "pointercancel"]) {
      const event = touchEvent(type);
      item.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    flushSync();
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(command).not.toHaveBeenCalled();

    const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    item.dispatchEvent(mouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);
    item.click();
    expect(command).toHaveBeenCalledExactlyOnceWith({
      id: "engineering",
      text: "Engineering",
      itemType: "circle",
      emoji: "🔧",
      contextLabel: undefined,
    });
  });
});

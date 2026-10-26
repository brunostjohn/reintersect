// @vitest-environment jsdom

import { getTableExtensions } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TableBarHarness from "./TableBarHarness.test.svelte";
import { doc, PLAIN_TABLE } from "./tableStoryFixtures.ts";

vi.mock("@reintersect/ui", async () => {
  const { DropdownMenu, mergeProps, Separator, Tooltip } = await import("bits-ui");

  return {
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    mergeProps,
    COMPACT_MENU_CONTENT_CLASS: "",
    Separator: Separator.Root,
    Tooltip,
    Dropdown: DropdownMenu,
  };
});

class ObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const editors: Editor[] = [];
const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", ObserverStub);
  vi.stubGlobal("IntersectionObserver", ObserverStub);
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => [],
  });
  Object.defineProperty(Range.prototype, "getBoundingClientRect", {
    configurable: true,
    value: () => new DOMRect(),
  });
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
});

const settle = async (ms = 0) => {
  vi.advanceTimersByTime(ms);
  flushSync();
  await tick();
};

const focusEvent = (
  type: "focusin" | "focusout",
  target: EventTarget,
  related: EventTarget | null,
) => target.dispatchEvent(new FocusEvent(type, { bubbles: true, relatedTarget: related }));

const key = (name: string, target: EventTarget) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));

const toolbar = () => document.querySelector('[role="toolbar"]');

const rowTrigger = () => {
  const element = document.querySelector<HTMLButtonElement>(
    '[data-table-bar-control][aria-label="Row"]',
  );

  if (!element) throw new Error("row trigger missing");

  return element;
};

const renderBar = async () => {
  const element = document.createElement("div");

  document.body.append(element);

  const editor = new Editor({
    element,
    content: doc(PLAIN_TABLE),
    extensions: [StarterKit, ...getTableExtensions({ resizable: true })],
  });

  editors.push(editor);
  editor.commands.setTextSelection(4);
  mounted.push(mount(TableBarHarness, { props: { editor }, target: document.body }));
  await settle();

  focusEvent("focusin", editor.view.dom, null);
  await settle();

  return editor;
};

describe("TableBar", () => {
  it("shows while the caret sits in a table cell", async () => {
    await renderBar();

    expect(toolbar()?.getAttribute("aria-label")).toBe("Table options");
  });

  it("keeps the same toolbar through opening and closing a menu", async () => {
    await renderBar();

    const before = toolbar();

    rowTrigger().focus();
    await settle();
    key("Enter", rowTrigger());
    await settle();
    expect(document.querySelector('[role="menu"]')).not.toBeNull();

    focusEvent("focusout", document.activeElement ?? document.body, null);
    await settle();
    key("Escape", document.activeElement ?? document);
    await settle();

    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    expect(toolbar()).toBe(before);
    expect(before?.isConnected).toBe(true);

    rowTrigger().dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    await settle(1000);
    expect(document.querySelector("[data-tooltip-content]")).toBeNull();
  });

  it("keeps the same toolbar while focus returns from the bar to the editor", async () => {
    const editor = await renderBar();
    const before = toolbar();

    rowTrigger().focus();
    await settle();
    focusEvent("focusout", rowTrigger(), editor.view.dom);
    await settle();
    focusEvent("focusin", editor.view.dom, rowTrigger());
    await settle(10);

    expect(toolbar()).toBe(before);
  });

  it("hides once focus moves outside the editor and the bar", async () => {
    await renderBar();

    const outside = document.createElement("input");

    document.body.append(outside);
    outside.focus();
    await settle();

    expect(toolbar()).toBeNull();
  });
});

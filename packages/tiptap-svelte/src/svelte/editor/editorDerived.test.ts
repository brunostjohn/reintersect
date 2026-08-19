// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./EditorDerivedHarness.test.svelte";

const editors: Editor[] = [];
const mounted: Array<ReturnType<typeof mount>> = [];

class TextSnapshot {
  #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  get value(): string {
    return this.#value;
  }
}

const NON_PLAIN_SELECTORS: Array<[string, (value: string) => unknown]> = [
  ["Set", (value) => new Set(value)],
  ["Map", (value) => new Map([[value, value.length]])],
  ["Date", (value) => new Date(value.length)],
  ["class instance", (value) => new TextSnapshot(value)],
];

const createEditor = (content: string) => {
  const editor = new Editor({
    content,
    element: document.createElement("div"),
    extensions: [StarterKit],
  });
  editors.push(editor);
  return editor;
};

const mountHarness = (props: ComponentProps<typeof Harness>) => {
  const component = mount(Harness, { props, target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  for (const editor of editors.splice(0)) {
    if (!editor.isDestroyed) editor.destroy();
  }
  document.body.replaceChildren();
});

describe("editorDerived", () => {
  it("computes eagerly per editor and stays undefined without one", () => {
    const selector = vi.fn((editor: Editor) => editor.state.doc.textContent);
    const component = mountHarness({ selector });

    expect(component.current()).toBeUndefined();
    expect(selector).not.toHaveBeenCalled();

    component.setEditor(createEditor("<p>hello</p>"));
    flushSync();

    expect(component.current()).toBe("hello");
  });

  it("coalesces a burst of transactions into one recompute", async () => {
    const selector = vi.fn((editor: Editor) => editor.state.doc.textContent);
    const component = mountHarness({ selector });
    const editor = createEditor("<p></p>");
    component.setEditor(editor);
    flushSync();
    const callsAfterSubscribe = selector.mock.calls.length;

    editor.view.dispatch(editor.state.tr.insertText("a"));
    editor.view.dispatch(editor.state.tr.insertText("b"));
    editor.view.dispatch(editor.state.tr.insertText("c"));
    expect(selector).toHaveBeenCalledTimes(callsAfterSubscribe);

    await Promise.resolve();

    expect(selector).toHaveBeenCalledTimes(callsAfterSubscribe + 1);
    expect(component.current()).toBe("abc");
  });

  it("keeps the previous snapshot when equals reports no change", async () => {
    const component = mountHarness({
      selector: (editor: Editor) => ({ empty: editor.state.doc.textContent.length === 0 }),
    });
    const editor = createEditor("<p>stable</p>");
    component.setEditor(editor);
    flushSync();
    const before = component.current();

    editor.view.dispatch(editor.state.tr.insertText("!"));
    await Promise.resolve();

    expect(component.current()).toBe(before);
  });

  it.each(NON_PLAIN_SELECTORS)("re-publishes changed %s values", async (_name, select) => {
    const component = mountHarness({
      selector: (editor: Editor) => select(editor.state.doc.textContent),
    });
    const editor = createEditor("<p>before</p>");
    component.setEditor(editor);
    flushSync();
    const before = component.current();

    editor.view.dispatch(editor.state.tr.insertText("!"));
    await Promise.resolve();

    expect(component.current()).not.toBe(before);
  });

  it("ignores pending work from a swapped-out editor", async () => {
    const component = mountHarness({ selector: (editor: Editor) => editor.state.doc.textContent });
    const first = createEditor("<p>first</p>");
    const second = createEditor("<p>second</p>");
    component.setEditor(first);
    flushSync();

    first.view.dispatch(first.state.tr.insertText("stale"));
    component.setEditor(second);
    flushSync();
    expect(component.current()).toBe("second");

    await Promise.resolve();
    first.view.dispatch(first.state.tr.insertText("more"));
    await Promise.resolve();

    expect(component.current()).toBe("second");
  });

  it("stays inert when the editor is destroyed with a flush pending", async () => {
    const component = mountHarness({ selector: (editor: Editor) => editor.state.doc.textContent });
    const editor = createEditor("<p>alive</p>");
    component.setEditor(editor);
    flushSync();

    editor.view.dispatch(editor.state.tr.insertText("?"));
    editor.destroy();
    await Promise.resolve();

    expect(component.current()).toBe("alive");
  });
});

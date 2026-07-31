// @vitest-environment jsdom

import { TextSelection } from "@tiptap/pm/state";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CodeBlockHarness from "./CodeBlockHarness.test.svelte";

vi.mock("./CodeBlockShell.svelte", async () => ({
  default: (await import("./CodeBlockShellStub.test.svelte")).default,
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const mountHarness = () => {
  const component = mount(CodeBlockHarness, { target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

const focusInsideCodeBlock = (component: ReturnType<typeof mountHarness>) => {
  const editor = component.getEditor();
  if (!editor) throw new Error("editor not created");

  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3)));
  editor.view.dom.dispatchEvent(new FocusEvent("focus"));
  return editor;
};

describe("CodeBlockView", () => {
  it("tracks selection-inside through coalesced editor events", async () => {
    const component = mountHarness();
    focusInsideCodeBlock(component);

    await Promise.resolve();
    flushSync();

    expect(
      document.querySelector('[data-testid="code-block-shell"]')?.getAttribute("data-force-expand"),
    ).toBe("true");
  });

  it("safely unmounts a focused editor containing a code block", async () => {
    const component = mountHarness();
    focusInsideCodeBlock(component);
    await Promise.resolve();
    flushSync();

    expect(() => flushSync(() => component.hideEditor())).not.toThrow();
    await Promise.resolve();
  });
});

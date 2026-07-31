// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import TiptapFocus from "./TiptapFocus.test.svelte";

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  IsPhone: class MockIsPhone {
    current = false;
  },
}));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountFocusHarness = (props: { saveKey?: string } = {}) => {
  const component = mount(TiptapFocus, { props, target: document.body });
  mounted.push(component);
  flushSync();
  return component;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  localStorage.clear();
});

describe("Tiptap controller", () => {
  it("safely removes a focused editor while templates stay reactive", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(component.isFocused()).toBe(true);
    await Promise.resolve();
    flushSync();
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");

    expect(() => flushSync(() => component.hideEditor())).not.toThrow();
    await Promise.resolve();
    flushSync();
    expect(component.isFocused()).toBe(false);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("blurred");
  });

  it("reads focus live before the template converges", async () => {
    const component = mountFocusHarness();

    component.focusEditor();

    expect(component.isFocused()).toBe(true);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("blurred");

    await Promise.resolve();
    flushSync();
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");
  });

  it("converges on the newest focus state after a blur/focus burst", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    await Promise.resolve();
    component.blurEditor();
    component.focusEditor();
    await Promise.resolve();
    flushSync();

    expect(component.isFocused()).toBe(true);
    expect(document.querySelector('[data-testid="focus-state"]')?.textContent).toBe("focused");
  });

  it("keeps content capture synchronous", () => {
    const component = mountFocusHarness();

    component.insertText("x");

    expect(component.boundText()).toBe("x");
  });

  it("survives a synchronous insert, clear, unmount race", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(() => flushSync(() => component.submitRace())).not.toThrow();
    await Promise.resolve();
    flushSync();

    expect(component.boundText()).toBeUndefined();
    expect(component.isFocused()).toBe(false);
  });

  it("does not report stale focus after detaching a focused editor and reattaching", async () => {
    const component = mountFocusHarness();

    component.focusEditor();
    expect(component.isFocused()).toBe(true);

    flushSync(() => component.hideEditorWithoutBlur());
    expect(component.isFocused()).toBe(false);

    flushSync(() => component.showEditor());
    await Promise.resolve();
    flushSync();

    expect(component.isFocused()).toBe(false);
  });

  it("keeps editor content across detach and reattach", () => {
    const component = mountFocusHarness();

    component.insertText("kept");
    flushSync(() => component.hideEditor());
    expect(component.isAttached()).toBe(false);
    expect(component.editorText()).toBe("kept");

    flushSync(() => component.showEditor());
    expect(component.isAttached()).toBe(true);
    expect(component.editorText()).toBe("kept");
  });

  it("ignores cleanup from a stale mount point", () => {
    const component = mountFocusHarness();
    component.focusEditor();
    expect(component.isFocused()).toBe(true);

    flushSync(() => component.showReplacement());
    expect(component.activeMountPoint()).toBe("replacement");
    expect(component.isFocused()).toBe(false);

    flushSync(() => component.hideEditor());

    expect(component.isAttached()).toBe(true);
    expect(component.activeMountPoint()).toBe("replacement");
  });

  it("tracks live config getters independently", async () => {
    const component = mountFocusHarness();
    component.insertText("stay");
    const before = component.configReadCounts();

    flushSync(() => component.bumpUnrelatedConfigInput());
    await Promise.resolve();
    flushSync();

    expect(component.editorText()).toBe("stay");
    expect(component.configReadCounts().saveKey).toBe(before.saveKey);
    expect(component.configReadCounts().scrollMargin).toBeGreaterThan(before.scrollMargin);
  });

  it("loads the matching draft when the save key changes", async () => {
    const component = mountFocusHarness({ saveKey: "first" });
    component.insertText("first draft");

    flushSync(() => component.switchSaveKey("second"));
    await Promise.resolve();
    flushSync();
    expect(component.editorText()).toBe("");

    component.insertText("second draft");
    flushSync(() => component.switchSaveKey("first"));
    await Promise.resolve();
    flushSync();

    expect(component.editorText()).toBe("first draft");
  });

  it("restores a persisted draft for the same saveKey without emitting a content change", async () => {
    const first = mountFocusHarness({ saveKey: "test::draft" });
    first.insertText("draft text");
    await unmount(first);
    mounted.splice(mounted.indexOf(first), 1);

    const second = mountFocusHarness({ saveKey: "test::draft" });

    expect(second.editorText()).toBe("draft text");
    // A restore emitting synchronously inside createTiptap() would crash consumers whose capture
    // callbacks reference declarations below the createTiptap call (TDZ).
    expect(second.contentChangeCount()).toBe(0);

    second.insertText("!");
    expect(second.contentChangeCount()).toBe(1);
  });
});

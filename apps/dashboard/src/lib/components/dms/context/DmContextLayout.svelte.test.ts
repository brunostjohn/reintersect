import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DmContextLayoutHarness from "./DmContextLayoutHarness.test.svelte";
import { DM_CONTEXT_DEFAULT_PERCENT, DM_CONTEXT_MIN_PERCENT } from "./dmContextOpen.svelte";

const mountLayout = () => {
  const onchatmount = vi.fn();
  const onchatdestroy = vi.fn();
  const harness = mount(DmContextLayoutHarness, {
    props: { onchatmount, onchatdestroy },
    target: document.body,
  });

  flushSync();

  return { harness, onchatmount, onchatdestroy };
};

const chat = () => document.body.querySelector("[data-test-chat]");

const handle = () => document.body.querySelector("[data-pane-resizer]");

const sidePane = () => document.body.querySelector<HTMLElement>("[data-dm-context-pane]");

const panel = () => document.body.querySelector("[data-test-panel]");

afterEach(() => {
  document.body.replaceChildren();
});

describe("DmContextLayout", () => {
  it("renders the chat alone, with no handle and no pane, while the panel is unavailable", async () => {
    const { harness, onchatmount } = mountLayout();

    expect(chat()).not.toBeNull();
    expect(onchatmount).toHaveBeenCalledOnce();
    expect(handle()).toBeNull();
    expect(sidePane()).toBeNull();
    expect(panel()).toBeNull();
    expect(document.body.querySelector("[data-dm-context-drawer]")).toBeNull();

    await unmount(harness);
  });

  it("keeps the chat mounted when the flag resolves on after the first render", async () => {
    const { harness, onchatmount, onchatdestroy } = mountLayout();
    const mounted = chat();

    harness.setEnabled(true);
    flushSync();

    expect(chat()).toBe(mounted);
    expect(onchatmount).toHaveBeenCalledOnce();
    expect(onchatdestroy).not.toHaveBeenCalled();
    expect(handle()).not.toBeNull();
    expect(sidePane()).not.toBeNull();
    expect(panel()).toBeNull();

    await unmount(harness);
  });

  it("opens and closes the panel beside the same chat", async () => {
    const { harness, onchatmount, onchatdestroy } = mountLayout();
    const mounted = chat();

    harness.setEnabled(true);
    harness.setOpen(true);
    flushSync();

    expect(panel()?.getAttribute("data-test-panel")).toBe("side");
    expect(sidePane()?.contains(panel())).toBe(true);
    expect(handle()?.getAttribute("tabindex")).toBe("0");

    harness.setOpen(false);
    flushSync();

    expect(handle()?.getAttribute("tabindex")).toBe("-1");
    expect(chat()).toBe(mounted);
    expect(onchatmount).toHaveBeenCalledOnce();
    expect(onchatdestroy).not.toHaveBeenCalled();

    await unmount(harness);
  });

  it("opens from closed at the remembered width, not the pane's minimum", async () => {
    const { harness } = mountLayout();

    harness.setEnabled(true);
    flushSync();
    harness.setOpen(true);
    flushSync();

    expect(DM_CONTEXT_DEFAULT_PERCENT).toBeGreaterThan(DM_CONTEXT_MIN_PERCENT);
    expect(harness.storedSize()).toBe(DM_CONTEXT_DEFAULT_PERCENT);
    expect(Number(sidePane()?.style.flexGrow)).toBe(DM_CONTEXT_DEFAULT_PERCENT);

    await unmount(harness);
  });

  it("drops the handle and the pane again when the panel stops being available", async () => {
    const { harness, onchatmount, onchatdestroy } = mountLayout();
    const mounted = chat();

    harness.setEnabled(true);
    flushSync();
    harness.setEnabled(false);
    flushSync();

    expect(handle()).toBeNull();
    expect(sidePane()).toBeNull();
    expect(chat()).toBe(mounted);
    expect(onchatmount).toHaveBeenCalledOnce();
    expect(onchatdestroy).not.toHaveBeenCalled();

    await unmount(harness);
  });
});

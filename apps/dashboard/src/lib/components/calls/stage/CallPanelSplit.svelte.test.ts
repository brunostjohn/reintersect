import { fireEvent } from "@testing-library/svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { PANEL_DEFAULT_SIZE, panelConstraints } from "$lib/components/calls/panel/panelSizing";
import CallPanelSplitHarness from "./CallPanelSplit.test.svelte";
import { callPanelWidthStorageKey } from "./callPanelWidth.svelte";

HTMLElement.prototype.animate = () => ({ cancel: vi.fn() }) as never;

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const USER_ID = "user_kai";
const OTHER_USER_ID = "user_ana";
const SAVED_PERCENT = 33;
const NARROW_GROUP_PX = 640;

interface MountOptions {
  readonly initiallyOpen?: boolean;
  readonly userId?: string;
}

const mountSplit = (options: MountOptions = {}) => {
  const harness = mount(CallPanelSplitHarness, {
    target: document.body,
    props: { initiallyOpen: options.initiallyOpen ?? false },
    context:
      options.userId === undefined
        ? new Map()
        : new Map([[AUTH_CTX_KEY, { userId: options.userId }]]),
  });

  flushSync();

  return harness;
};

const panelSize = () => {
  const pane = document.body.querySelector<HTMLElement>("#call-panel");

  return pane ? Number(pane.style.flexGrow) : undefined;
};

const savedSize = (userId = USER_ID) => {
  const stored = localStorage.getItem(callPanelWidthStorageKey(userId));

  return stored === null ? undefined : JSON.parse(stored).size;
};

const saveSize = (size: number, userId = USER_ID) => {
  localStorage.setItem(callPanelWidthStorageKey(userId), JSON.stringify({ size }));
};

const widenPanelFromHandle = async () => {
  const handle = document.body.querySelector<HTMLElement>("[data-pane-resizer]");

  if (handle === null) throw new Error("missing pane resizer");

  await fireEvent.keyDown(handle, { key: "ArrowLeft" });
  flushSync();
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  localStorage.clear();
});

describe("CallPanelSplit", () => {
  it("opens at the width the member left it at last call", async () => {
    saveSize(SAVED_PERCENT);

    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    expect(panelSize()).toBe(SAVED_PERCENT);
    expect(savedSize()).toBe(SAVED_PERCENT);

    await unmount(harness);
  });

  it("reopens a closed panel at the remembered width", async () => {
    saveSize(SAVED_PERCENT);

    const harness = mountSplit({ userId: USER_ID });

    harness.setOpen(true);
    flushSync();

    expect(panelSize()).toBe(SAVED_PERCENT);

    await unmount(harness);
  });

  it("remembers a width resized from the handle", async () => {
    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    expect(panelSize()).toBe(PANEL_DEFAULT_SIZE);

    await widenPanelFromHandle();

    expect(panelSize()).toBe(PANEL_DEFAULT_SIZE + 10);
    expect(savedSize()).toBe(PANEL_DEFAULT_SIZE + 10);

    await unmount(harness);
  });

  it("clamps a remembered width to the panel bounds without rewriting it", async () => {
    saveSize(90);

    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    expect(panelSize()).toBe(panelConstraints(0).panelMax);
    expect(savedSize()).toBe(90);

    await unmount(harness);
  });

  it("keeps the remembered width when a narrow window forces the panel wider", async () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(NARROW_GROUP_PX);
    saveSize(SAVED_PERCENT);

    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    expect(panelSize()).toBe(panelConstraints(NARROW_GROUP_PX).panelMin);
    expect(savedSize()).toBe(SAVED_PERCENT);

    await unmount(harness);
  });

  it("keeps the remembered width when the panel closes", async () => {
    saveSize(SAVED_PERCENT);

    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    harness.setOpen(false);
    flushSync();

    expect(panelSize()).toBe(0);
    expect(savedSize()).toBe(SAVED_PERCENT);

    harness.setOpen(true);
    flushSync();

    expect(panelSize()).toBe(SAVED_PERCENT);

    await unmount(harness);
  });

  it("keeps each member's width under their own key", async () => {
    saveSize(SAVED_PERCENT, OTHER_USER_ID);

    const harness = mountSplit({ userId: USER_ID, initiallyOpen: true });

    expect(panelSize()).toBe(PANEL_DEFAULT_SIZE);

    await widenPanelFromHandle();

    expect(savedSize()).toBe(PANEL_DEFAULT_SIZE + 10);
    expect(savedSize(OTHER_USER_ID)).toBe(SAVED_PERCENT);

    await unmount(harness);
  });

  it("lets a guest without a user resize for the visit without storing anything", async () => {
    const harness = mountSplit({ initiallyOpen: true });

    expect(panelSize()).toBe(PANEL_DEFAULT_SIZE);

    await widenPanelFromHandle();

    expect(panelSize()).toBe(PANEL_DEFAULT_SIZE + 10);
    expect(localStorage.length).toBe(0);

    await unmount(harness);
  });
});

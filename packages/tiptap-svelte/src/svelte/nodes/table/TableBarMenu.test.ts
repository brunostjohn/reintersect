// @vitest-environment jsdom

import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TableBarMenuHarness from "./TableBarMenuHarness.test.svelte";

vi.mock("@reintersect/ui", async () => {
  const { DropdownMenu, mergeProps, Tooltip } = await import("bits-ui");

  return {
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    mergeProps,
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

const OUTSIDE = { clientX: 400, clientY: 400 };

const mounted: Array<ReturnType<typeof mount>> = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", ObserverStub);
  vi.stubGlobal("IntersectionObserver", ObserverStub);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = async (ms = 0) => {
  vi.advanceTimersByTime(ms);
  flushSync();
  await tick();
};

const trigger = () => {
  const element = document.querySelector<HTMLButtonElement>('[aria-label="Row"]');

  if (!element) throw new Error("menu trigger missing");

  return element;
};

const pointer = (type: string, target: EventTarget, point = { clientX: 0, clientY: 0 }) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...point }));

const key = (name: string, target: EventTarget) =>
  target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));

const tooltipOpen = () => document.querySelector("[data-tooltip-content]") !== null;

const menuOpen = () => document.querySelector('[role="menu"]') !== null;

const openMenuWhileHovered = async () => {
  mounted.push(mount(TableBarMenuHarness, { target: document.body }));
  await settle();

  pointer("pointermove", trigger());
  await settle(600);
  expect(tooltipOpen()).toBe(true);

  key("Enter", trigger());
  await settle();
  expect(menuOpen()).toBe(true);
  await vi.waitFor(() => expect(tooltipOpen()).toBe(false));

  pointer("pointerleave", trigger());
  await settle();
};

const closePaths = [
  {
    name: "Escape",
    close: () => key("Escape", document.activeElement ?? document),
  },
  {
    name: "a second click on the trigger",
    close: () =>
      trigger().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 })),
  },
];

describe("TableBarMenu trigger tooltip", () => {
  it.each(closePaths)("stays hidden after the menu closes by $name", async ({ close }) => {
    await openMenuWhileHovered();

    close();
    await settle();
    await vi.waitFor(() => expect(menuOpen()).toBe(false));

    pointer("pointermove", trigger());
    await settle(1000);
    expect(tooltipOpen()).toBe(false);
  });

  it("stays hidden when focus bounces back to the trigger after Escape", async () => {
    await openMenuWhileHovered();

    key("Escape", document.activeElement ?? document);
    await settle();
    trigger().focus();
    trigger().blur();
    await settle(150);
    trigger().focus();
    await settle();

    pointer("pointermove", trigger());
    await settle(1000);
    expect(tooltipOpen()).toBe(false);
  });

  it("stays hidden when focus detours through the editor after Escape", async () => {
    await openMenuWhileHovered();

    const editor = document.createElement("div");

    editor.tabIndex = 0;
    document.body.append(editor);
    key("Escape", document.activeElement ?? document);
    await settle();
    trigger().focus();
    editor.focus();
    await settle(140);
    trigger().focus();
    await settle();

    pointer("pointermove", trigger());
    await settle(1000);
    expect(tooltipOpen()).toBe(false);
  });

  it("comes back once the pointer leaves and returns", async () => {
    await openMenuWhileHovered();

    key("Escape", document.activeElement ?? document);
    await settle();
    pointer("pointermove", trigger());
    await settle(1000);
    expect(tooltipOpen()).toBe(false);

    pointer("pointerleave", trigger(), OUTSIDE);
    pointer("pointermove", document.body, OUTSIDE);
    await settle(1000);

    pointer("pointerenter", trigger());
    pointer("pointermove", trigger());
    await settle(100);
    expect(tooltipOpen()).toBe(false);

    await settle(500);
    expect(tooltipOpen()).toBe(true);
  });
});

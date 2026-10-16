// @vitest-environment jsdom

import type { BlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockActionsAdapter } from "#svelte/nodes/blockUi/context/index.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HOVER_ENGAGE_REST_MS } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
import { MENU } from "#svelte/nodes/blockUi/interactive/stories/storyActionTrees.ts";
import {
  DATE_PICKERS,
  SELECTS,
} from "#svelte/nodes/blockUi/interactive/stories/storyInputTrees.ts";
import { block, node } from "#svelte/nodes/blockUi/interactive/stories/storyTrees.ts";
import LiveBlockHarness from "./LiveBlockHarness.test.svelte";

const LIVE_TRIGGERS = "[data-dropdown-menu-trigger], [data-select-trigger], [data-popover-trigger]";

const mounted: Array<ReturnType<typeof mount>> = [];

const actions = (): IntegrationBlockActionsAdapter => ({
  dispatch: vi.fn(() => Promise.resolve({ status: "completed" as const })),
  setViewerValue: vi.fn(),
  reopen: vi.fn(),
  searchOptions: vi.fn(() => Promise.resolve({ status: "completed" as const, options: [] })),
});

const show = (tree: BlockUiDocument) => {
  mounted.push(
    mount(LiveBlockHarness, { target: document.body, props: { tree, actions: actions() } }),
  );
  flushSync();
};

const flipRow = () => {
  document.querySelector<HTMLElement>("[data-flip-row]")?.click();
  flushSync();
};

const frame = () => document.querySelector<HTMLElement>('[data-type="uiBlock"]');

const pointer = (type: string, pointerType: string) => {
  const event = new MouseEvent(type);

  Object.defineProperty(event, "pointerType", { value: pointerType });

  return event;
};

const buttonNamed = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find((element) =>
    element.textContent?.includes(name),
  );

const TABLE = block(
  "Incidents",
  node("uiTable", {
    label: "Incidents",
    columns: [
      { key: "title", label: "Incident", kind: "text", sortable: true },
      { key: "minutes", label: "Minutes", kind: "number", sortable: true },
    ],
    rows: [
      {
        key: "row_1",
        cells: { title: "Incident 1", minutes: 7 },
        menu: [{ itemType: "link", label: "Open", href: "https://status.example.com/1" }],
      },
      { key: "row_2", cells: { title: "Incident 2", minutes: 14 } },
    ],
  }),
);

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (media: string) => ({
      media,
      matches: false,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  for (const component of mounted.splice(0)) unmount(component);
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("static block controls", () => {
  it("paint stand-ins with no popup roots, then swap in live triggers when the row goes live", () => {
    show(MENU);

    expect(frame()?.dataset.live).toBe("false");
    expect(document.querySelector(LIVE_TRIGGERS)).toBeNull();
    expect(buttonNamed("Incident actions")?.getAttribute("aria-haspopup")).toBe("menu");

    flipRow();

    expect(frame()?.dataset.live).toBe("true");
    expect(buttonNamed("Incident actions")?.hasAttribute("data-dropdown-menu-trigger")).toBe(true);
  });

  it("swap both select kinds for their live triggers", () => {
    show(SELECTS);

    expect(document.querySelector(LIVE_TRIGGERS)).toBeNull();

    flipRow();

    expect(document.querySelector("[data-select-trigger]")).not.toBeNull();
    expect(document.querySelector("[data-popover-trigger]")).not.toBeNull();
  });

  it("swap the date picker stand-in for the live picker with the same field", () => {
    show(DATE_PICKERS);

    expect(document.querySelectorAll("[data-date-field-input]")).toHaveLength(2);
    expect(document.querySelector("[data-popover-trigger]")).toBeNull();

    flipRow();

    expect(document.querySelectorAll("[data-date-field-input]")).toHaveLength(2);
    expect(document.querySelectorAll("[data-popover-trigger]")).toHaveLength(2);
  });

  it("open a static menu once its click has upgraded the block", async () => {
    show(MENU);
    buttonNamed("Incident actions")?.click();

    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
    expect(frame()?.dataset.live).toBe("true");
  });

  it("open a static date picker once its click has upgraded the block", async () => {
    show(DATE_PICKERS);
    document.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.click();

    await vi.waitFor(() =>
      expect(document.querySelector("[data-date-time-picker]")).not.toBeNull(),
    );
  });

  it("open a static table's sort and row menus once their click has upgraded the block", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      DOMRect.fromRect({ width: 320, height: 100 }),
    );
    show(TABLE);

    const sort = document.querySelector<HTMLElement>("[data-table-sort]");

    expect(sort?.hasAttribute("data-dropdown-menu-trigger")).toBe(false);
    sort?.click();
    await vi.waitFor(() =>
      expect(document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(2),
    );
  });

  it("open a static row menu once its click has upgraded the block", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      DOMRect.fromRect({ width: 520, height: 100 }),
    );
    show(TABLE);
    document.querySelector<HTMLElement>('[aria-label="Actions for Incident 1"]')?.click();

    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
  });

  it("upgrade once a mouse rests on the block", async () => {
    show(MENU);
    frame()?.dispatchEvent(pointer("pointerenter", "mouse"));

    await vi.waitFor(() => expect(frame()?.dataset.live).toBe("true"));
  });

  it("stay static while a mouse only passes over the block, as when the chat scrolls under it", async () => {
    show(MENU);
    frame()?.dispatchEvent(pointer("pointerenter", "mouse"));
    frame()?.dispatchEvent(pointer("pointerleave", "mouse"));
    await new Promise((resolve) => setTimeout(resolve, HOVER_ENGAGE_REST_MS * 2));
    flushSync();

    expect(frame()?.dataset.live).toBe("false");
  });

  it("stay static when a touch enters the block, so the tap lands on the stand-in", async () => {
    show(MENU);
    frame()?.dispatchEvent(pointer("pointerenter", "touch"));
    await new Promise((resolve) => setTimeout(resolve, HOVER_ENGAGE_REST_MS * 2));
    flushSync();

    expect(frame()?.dataset.live).toBe("false");
  });

  it("close an open menu when the row goes static, and keep it closed when it returns", async () => {
    show(MENU);
    flipRow();
    buttonNamed("Incident actions")?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());

    flipRow();
    flipRow();

    expect(frame()?.dataset.live).toBe("true");
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});

describe("focus across an upgrade", () => {
  it("hands focus from a static trigger to its live trigger", () => {
    show(MENU);
    buttonNamed("Incident actions")?.focus();

    flipRow();

    expect(document.activeElement?.textContent).toContain("Incident actions");
    expect(document.activeElement?.hasAttribute("data-dropdown-menu-trigger")).toBe(true);
  });

  it("moves no focus once the focused control has gone", () => {
    show(MENU);
    buttonNamed("Incident actions")?.focus();
    document.activeElement?.remove();
    flushSync();

    expect(document.activeElement).toBe(document.body);

    flipRow();
    flipRow();
    flipRow();

    expect(document.activeElement).toBe(document.body);
  });
});

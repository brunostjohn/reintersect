// @vitest-environment jsdom

import { autoUpdate } from "@floating-ui/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateFloatingPosition } from "./floatingPosition";

const createMenu = () => {
  const editor = document.createElement("div");
  const menu = document.createElement("div");
  document.body.append(editor, menu);
  menu.style.position = "fixed";
  menu.style.width = "max-content";

  const height = () =>
    Math.min(
      600,
      Number.parseFloat(menu.style.getPropertyValue("--suggestion-available-height")) || 600,
    );
  const width = () =>
    Math.min(
      400,
      Number.parseFloat(menu.style.getPropertyValue("--suggestion-available-width")) || 400,
    );

  Object.defineProperties(menu, {
    offsetHeight: { get: height },
    offsetWidth: { get: width },
  });
  vi.spyOn(menu, "getBoundingClientRect").mockImplementation(
    () =>
      new DOMRect(
        Number.parseFloat(menu.style.left) || 0,
        Number.parseFloat(menu.style.top) || 0,
        width(),
        height(),
      ),
  );

  return {
    menu,
    reference: {
      contextElement: editor,
      getBoundingClientRect: () => new DOMRect(16, 200, 0, 20),
    },
  };
};

const setViewport = () => {
  const viewport = Object.assign(new EventTarget(), {
    width: 375,
    height: 700,
    offsetTop: 0,
    offsetLeft: 0,
  });
  vi.stubGlobal("visualViewport", viewport);
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: 375,
  });
  Object.defineProperty(document.documentElement, "clientHeight", {
    configurable: true,
    value: 700,
  });

  return viewport;
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("suggestion floating position", () => {
  it("expands a previously constrained menu into the space above the composer", async () => {
    const viewport = setViewport();
    viewport.height = 350;
    const { menu, reference } = createMenu();
    reference.getBoundingClientRect = () => new DOMRect(16, 304, 0, 20);
    menu.style.setProperty("--suggestion-available-height", "8px");
    updateFloatingPosition(reference, menu);

    await vi.waitFor(() => {
      const rect = menu.getBoundingClientRect();
      expect(rect.height).toBeGreaterThan(200);
      expect(rect.bottom).toBeLessThanOrEqual(296);
    });
  });

  it("keeps an oversized menu within the visible viewport", async () => {
    setViewport();
    const { menu, reference } = createMenu();
    updateFloatingPosition(reference, menu);

    await vi.waitFor(() => {
      const rect = menu.getBoundingClientRect();
      expect(menu.style.top).not.toBe("");
      expect(rect.left).toBeGreaterThanOrEqual(8);
      expect(rect.right).toBeLessThanOrEqual(367);
      expect(rect.top).toBeGreaterThanOrEqual(8);
      expect(rect.bottom).toBeLessThanOrEqual(692);
    });
  });

  it("keeps the menu inside resolved safe-area insets", async () => {
    const viewport = setViewport();
    viewport.height = 350;
    const { menu, reference } = createMenu();
    const computedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = computedStyle(element);
      if (element === menu) {
        style.scrollPaddingTop = "30px";
        style.scrollPaddingRight = "20px";
        style.scrollPaddingBottom = "34px";
        style.scrollPaddingLeft = "20px";
      }
      return style;
    });
    updateFloatingPosition(reference, menu);

    await vi.waitFor(() => {
      const rect = menu.getBoundingClientRect();
      expect(menu.style.top).not.toBe("");
      expect(rect.top).toBeGreaterThanOrEqual(38);
      expect(rect.right).toBeLessThanOrEqual(347);
      expect(rect.left).toBeGreaterThanOrEqual(28);
      expect(rect.bottom).toBeLessThanOrEqual(308);
    });
  });

  it("resizes for the keyboard and removes viewport listeners on cleanup", async () => {
    const viewport = setViewport();
    const { menu, reference } = createMenu();
    const update = vi.fn(() => updateFloatingPosition(reference, menu));
    const cleanup = autoUpdate(reference, menu, update);

    await vi.waitFor(() => expect(menu.style.top).not.toBe(""));
    viewport.height = 350;
    viewport.dispatchEvent(new Event("resize"));

    await vi.waitFor(() => {
      const rect = menu.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(8);
      expect(rect.bottom).toBeLessThanOrEqual(342);
    });

    const updatesBeforeScroll = update.mock.calls.length;
    viewport.offsetTop = 50;
    viewport.dispatchEvent(new Event("scroll"));
    expect(update.mock.calls.length).toBeGreaterThan(updatesBeforeScroll);

    cleanup();
    update.mockClear();
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
    expect(update).not.toHaveBeenCalled();
  });
});

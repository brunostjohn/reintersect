// @vitest-environment jsdom

import { createTextAnchor } from "@reintersect/tiptap/isomorphic";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANCHOR_HIGHLIGHT_ACTIVE_NAME,
  ANCHOR_HIGHLIGHT_FLASH_MS,
  ANCHOR_HIGHLIGHT_FLASH_NAME,
  ANCHOR_HIGHLIGHT_NAME,
  ANCHOR_HIGHLIGHT_PREVIEW_NAME,
  anchorHighlights,
  createAnchorHighlightController,
} from "./anchorHighlights";

class FakeHighlight extends Set<AbstractRange> {}

const registry = new Map<string, FakeHighlight>();
const TEXT = "Hello world\nSecond line\n";

const anchorFor = (exact: string) => {
  const start = TEXT.indexOf(exact);
  return createTextAnchor({ text: TEXT, start, end: start + exact.length });
};

const highlightText = (name: string) =>
  [...(registry.get(name) ?? [])].map((range) => (range as Range).toString());

const makeContainer = () => {
  const container = document.createElement("div");
  container.innerHTML = "<p>Hello world</p><p>Second line</p>";
  document.body.append(container);
  return container;
};

beforeEach(() => {
  registry.clear();
  vi.stubGlobal("Highlight", FakeHighlight);
  vi.stubGlobal("CSS", { highlights: registry });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("createAnchorHighlightController", () => {
  it("registers ranges for resolvable entries and drops orphans", () => {
    const onResolvedChange = vi.fn();
    const controller = createAnchorHighlightController({
      container: makeContainer(),
      onResolvedChange,
    });

    controller.setEntries([
      { key: "a", anchor: anchorFor("world") },
      { key: "b", anchor: { exact: "missing text", prefix: "", suffix: "", start: 3 } },
    ]);

    expect(controller.resolved.map(({ key }) => key)).toEqual(["a"]);
    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);
    expect(onResolvedChange).toHaveBeenCalledTimes(1);
  });

  it("replaces ranges on changed anchors and destroys only its own ranges", () => {
    const first = createAnchorHighlightController({ container: makeContainer() });
    const second = createAnchorHighlightController({ container: makeContainer() });

    first.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    second.setEntries([{ key: "b", anchor: anchorFor("line") }]);
    first.setEntries([{ key: "a", anchor: anchorFor("Second") }]);

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME).sort()).toEqual(["Second", "line"]);

    first.destroy();

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["line"]);
  });

  it("moves the active key between the resting and active highlights", () => {
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([
      { key: "a", anchor: anchorFor("world") },
      { key: "b", anchor: anchorFor("line") },
    ]);
    controller.setActive("b");

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);
    expect(highlightText(ANCHOR_HIGHLIGHT_ACTIVE_NAME)).toEqual(["line"]);

    controller.setActive(null);

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME).sort()).toEqual(["line", "world"]);
    expect(highlightText(ANCHOR_HIGHLIGHT_ACTIVE_NAME)).toEqual([]);
  });

  it("paints one preview range, replaces it, and clears it on destroy", () => {
    const container = makeContainer();
    const controller = createAnchorHighlightController({ container });
    const rangeOver = (node: Node | null | undefined, end: number) => {
      const range = document.createRange();

      if (!node) throw new Error("missing fixture text");
      range.setStart(node, 0);
      range.setEnd(node, end);
      return range;
    };

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    controller.setPreview(rangeOver(container.querySelector("p")?.firstChild, 5));

    expect(highlightText(ANCHOR_HIGHLIGHT_PREVIEW_NAME)).toEqual(["Hello"]);
    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);

    controller.setPreview(rangeOver(container.querySelectorAll("p")[1]?.firstChild, 6));

    expect(highlightText(ANCHOR_HIGHLIGHT_PREVIEW_NAME)).toEqual(["Second"]);

    controller.setPreview(null);

    expect(highlightText(ANCHOR_HIGHLIGHT_PREVIEW_NAME)).toEqual([]);

    controller.setPreview(rangeOver(container.querySelector("p")?.firstChild, 5));
    controller.destroy();

    expect(highlightText(ANCHOR_HIGHLIGHT_PREVIEW_NAME)).toEqual([]);
  });

  it("flashes a key for a bounded time", () => {
    vi.useFakeTimers();
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    controller.flash("a");

    expect(highlightText(ANCHOR_HIGHLIGHT_FLASH_NAME)).toEqual(["world"]);

    vi.advanceTimersByTime(ANCHOR_HIGHLIGHT_FLASH_MS);

    expect(highlightText(ANCHOR_HIGHLIGHT_FLASH_NAME)).toEqual([]);
    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);
  });

  it("re-resolves after the container's DOM changes", async () => {
    const container = makeContainer();
    const onResolvedChange = vi.fn();
    const controller = createAnchorHighlightController({ container, onResolvedChange });

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    container.innerHTML = "<p>Hello brave world</p><p>Second line</p>";

    await vi.waitFor(() => expect(onResolvedChange).toHaveBeenCalledTimes(2));

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);
    expect(controller.resolved[0]?.range.startContainer.isConnected).toBe(true);
  });

  it("registers no highlight while there is nothing to paint", () => {
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([]);
    controller.setActive(null);
    controller.setPreview(null);
    controller.destroy();

    expect(registry.size).toBe(0);
  });

  it("unregisters each highlight once its last range is removed", () => {
    vi.useFakeTimers();
    const container = makeContainer();
    const controller = createAnchorHighlightController({ container });
    const preview = document.createRange();
    const text = container.querySelector("p")?.firstChild;

    if (!text) throw new Error("missing fixture text");
    preview.setStart(text, 0);
    preview.setEnd(text, 5);

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    controller.setActive("a");
    controller.flash("a");
    controller.setPreview(preview);

    expect([...registry.keys()].sort()).toEqual(
      [
        ANCHOR_HIGHLIGHT_ACTIVE_NAME,
        ANCHOR_HIGHLIGHT_FLASH_NAME,
        ANCHOR_HIGHLIGHT_PREVIEW_NAME,
      ].sort(),
    );

    vi.advanceTimersByTime(ANCHOR_HIGHLIGHT_FLASH_MS);
    controller.setActive(null);

    expect([...registry.keys()].sort()).toEqual(
      [ANCHOR_HIGHLIGHT_NAME, ANCHOR_HIGHLIGHT_PREVIEW_NAME].sort(),
    );

    controller.destroy();

    expect(registry.size).toBe(0);
  });

  it("resolves without painting when CSS highlights are unsupported", () => {
    vi.unstubAllGlobals();
    const controller = createAnchorHighlightController({ container: makeContainer() });

    expect(() => {
      controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
      controller.setActive("a");
      controller.flash("a");
      controller.setPreview(document.createRange());
      controller.destroy();
    }).not.toThrow();
    expect(registry.size).toBe(0);
  });

  it("returns no hit when ranges have no client rects", () => {
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);

    expect(controller.hitTest(0, 0)).toBeNull();
  });

  it("exposes no rects when ranges cannot be measured or the key is unknown", () => {
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);

    expect(controller.rectsFor("a")).toEqual([]);
    expect(controller.rectsFor("missing")).toEqual([]);
  });

  it("shares one measurement pass between hit-testing and exposed rects", () => {
    const rect = new DOMRect(10, 20, 40, 16);
    const getClientRects = vi.fn(() => [rect]);
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: getClientRects,
    });
    const controller = createAnchorHighlightController({ container: makeContainer() });

    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);

    expect(controller.rectsFor("a")).toEqual([rect]);
    expect(controller.hitTest(20, 30)).toBe("a");
    expect(getClientRects).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("resize"));
    controller.rectsFor("a");

    expect(getClientRects).toHaveBeenCalledTimes(2);
    Reflect.deleteProperty(Range.prototype, "getClientRects");
  });

  it("reports layout changes on window resize while it has entries", () => {
    const onLayoutChange = vi.fn();
    const controller = createAnchorHighlightController({
      container: makeContainer(),
      onLayoutChange,
    });

    window.dispatchEvent(new Event("resize"));
    controller.setEntries([{ key: "a", anchor: anchorFor("world") }]);
    window.dispatchEvent(new Event("resize"));
    controller.destroy();
    window.dispatchEvent(new Event("resize"));

    expect(onLayoutChange).toHaveBeenCalledTimes(1);
  });
});

describe("anchorHighlights", () => {
  it("destroys the controller on cleanup", () => {
    const container = makeContainer();
    const cleanup = anchorHighlights(() => [{ key: "a", anchor: anchorFor("world") }])(container);

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual(["world"]);

    cleanup?.();

    expect(highlightText(ANCHOR_HIGHLIGHT_NAME)).toEqual([]);
  });
});

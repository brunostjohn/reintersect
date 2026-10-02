import { FileDiff } from "@pierre/diffs";
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentDiffBlockHarness from "./AgentDiffBlockHarness.test.svelte";

class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const PATH = "src/lib/server/router.ts";

const HUNK_ROWS = 24;

const hunk = (start: number) => [
  `@@ -${start},${HUNK_ROWS} +${start},${HUNK_ROWS} @@`,
  ...Array.from({ length: HUNK_ROWS }, (_, index) => {
    if (index === 3) return `-  const legacy${start + index} = resolveLegacy(${index});`;
    if (index === 4) return `+  const resolved${start + index} = resolve(${index});`;

    return `   const stable${start + index} = read(${index});`;
  }),
];

const PATCH = [
  `diff --git a/${PATH} b/${PATH}`,
  `--- a/${PATH}`,
  `+++ b/${PATH}`,
  ...hunk(1),
  ...hunk(80),
  ...hunk(160),
].join("\n");

const ruleFor = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);

  return start === -1 ? "" : css.slice(start, css.indexOf("}", start));
};

const renderBlock = (options: { lineNumbers?: boolean } = {}) => {
  const { container } = render(AgentDiffBlockHarness, {
    props: { change: { patch: PATCH, path: PATH, ...options } },
  });

  return () => container.querySelector(`[data-file-diff="${PATH}"]`) as HTMLElement | null;
};

const waitForScroller = async (viewer: () => HTMLElement | null) => {
  await waitFor(() => expect(viewer()?.shadowRoot?.querySelector("[data-code]")).toBeTruthy());

  return viewer()?.shadowRoot?.querySelector("[data-code]") as HTMLElement;
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AgentDiffBlock", () => {
  it("copies the patch through the shared copy button and its announcement", () => {
    renderBlock();

    const copy = screen.getByRole("button", { name: "Copy patch" });

    expect(copy.querySelector("[aria-live='polite']")).not.toBeNull();
  });

  it("leaves scrolling to the viewer and never caps the wrapper", () => {
    const viewer = renderBlock();
    const classes = viewer()?.className ?? "";

    expect(classes).not.toContain("overflow-y-auto");
    expect(classes).not.toContain("overflow-x-hidden");
    expect(classes).not.toContain("max-h-96");
  });

  it("caps the one element that already owns sideways scrolling", async () => {
    const viewer = renderBlock();
    const scroller = await waitForScroller(viewer);

    expect(scroller.closest("pre")?.getAttribute("data-overflow")).toBe("scroll");
    expect(scroller.querySelectorAll("[data-separator]").length).toBeGreaterThan(1);
    expect(scroller.querySelectorAll("[data-line]").length).toBeGreaterThan(HUNK_ROWS);

    const css = viewer()?.shadowRoot?.querySelector("[data-unsafe-css]")?.textContent ?? "";
    const rule = ruleFor(css, "[data-code]");

    expect(rule).toContain("max-height: 24rem");
    expect(rule).toContain("overflow: auto");
    expect(rule).toContain("overscroll-behavior: contain");
    expect(rule).not.toMatch(/overflow-y:\s*(hidden|clip)/u);
  });

  it("overlays the scrollbars and keeps the frame's corners round", async () => {
    const viewer = renderBlock();

    await waitForScroller(viewer);

    const css = viewer()?.shadowRoot?.querySelector("[data-unsafe-css]")?.textContent ?? "";
    const rule = ruleFor(css, "[data-code]");
    const frame = ruleFor(css, "[data-diff]");

    expect(rule).toContain("scrollbar-gutter: auto");
    expect(rule).not.toContain("scrollbar-gutter: stable");
    expect(rule).toContain("border-bottom-left-radius: calc(0.5rem - 1px)");
    expect(rule).toContain("border-bottom-right-radius: calc(0.5rem - 1px)");
    expect(frame).toContain("border-bottom-left-radius: calc(0.5rem - 1px)");
    expect(frame).toContain("border-bottom-right-radius: calc(0.5rem - 1px)");
  });

  it("renders the vertical bar at the same width as the horizontal one", async () => {
    const viewer = renderBlock();

    await waitForScroller(viewer);

    const css = viewer()?.shadowRoot?.querySelector("[data-unsafe-css]")?.textContent ?? "";
    const bar = ruleFor(css, "[data-code]::-webkit-scrollbar");

    expect(bar).toContain("width: var(--diffs-scrollbar-gutter)");
    expect(bar).toContain("height: var(--diffs-scrollbar-gutter)");
    expect(bar).not.toMatch(/width:\s*0/u);
    expect(ruleFor(css, "[data-code]::-webkit-scrollbar-thumb")).toContain(
      "background-color: hsl(var(--muted-foreground) / 0.3)",
    );
    expect(ruleFor(css, "[data-code]::-webkit-scrollbar-corner")).toContain(
      "background-color: transparent",
    );
  });

  it("lets the keyboard reach the scroller", async () => {
    const viewer = renderBlock();
    const scroller = await waitForScroller(viewer);

    expect(scroller.getAttribute("tabindex")).toBe("0");
    expect(scroller.getAttribute("aria-label")).toBe(`${PATH} diff`);
  });

  it("renders once per patch however often the change around it is rebuilt", async () => {
    const renderSpy = vi.spyOn(FileDiff.prototype, "render");
    const mountRenders = () =>
      renderSpy.mock.calls.filter(([options]) => options.fileContainer !== undefined).length;
    const change = { path: PATH, patch: PATCH, additions: 3 };
    const rendered = render(AgentDiffBlockHarness, { props: { change } });

    await waitFor(() => expect(mountRenders()).toBe(1));

    await rendered.rerender({ change: { ...change } });
    await rendered.rerender({ change: { ...change, additions: 4 } });

    expect(mountRenders()).toBe(1);

    await rendered.rerender({
      change: { ...change, patch: PATCH.replaceAll("resolveLegacy", "resolveCurrent") },
    });

    await waitFor(() => expect(mountRenders()).toBe(2));
  });

  it("numbers lines by default and drops the numbers for a snippet", async () => {
    const numbered = await waitForScroller(renderBlock());

    expect(numbered.closest("pre")?.hasAttribute("data-disable-line-numbers")).toBe(false);
    cleanup();

    const snippet = await waitForScroller(renderBlock({ lineNumbers: false }));

    expect(snippet.closest("pre")?.hasAttribute("data-disable-line-numbers")).toBe(true);
  });
});

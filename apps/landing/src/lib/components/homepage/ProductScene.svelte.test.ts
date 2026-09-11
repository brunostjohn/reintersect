import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductScene from "./ProductScene.svelte";

vi.mock("$lib/components/homepage/product/ProductCanvas.svelte", async () => {
  const { default: Stub } = await import("./HeroPreviewStub.test.svelte");
  return { default: Stub };
});
vi.mock("./StoryCursor.svelte", () => ({ default: () => {} }));

const stubMedia = (matches: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

const stubWidth = (width: number) =>
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);

class StubResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("product scene variants", () => {
  beforeEach(() => {
    stubMedia(false);
    vi.stubGlobal("ResizeObserver", StubResizeObserver);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps only the desktop replica on a wide stage", async () => {
    stubWidth(1000);
    const view = render(ProductScene, { props: { chapter: "discuss" } });
    await settle();

    expect(view.container.querySelectorAll(".chapter-scene-variant")).toHaveLength(1);
    expect(view.container.querySelector(".chapter-scene-compact")).toBeNull();
    expect(view.container.querySelector('[data-stub-compact="false"]')).not.toBeNull();
    expect(
      view.container.querySelector(".chapter-product-stage")?.getAttribute("data-compact"),
    ).toBe("false");
  });

  it("keeps only the compact replica on a narrow stage", async () => {
    stubWidth(390);
    const view = render(ProductScene, { props: { chapter: "discuss" } });
    await settle();

    expect(view.container.querySelectorAll(".chapter-scene-variant")).toHaveLength(1);
    expect(view.container.querySelector(".chapter-scene-compact")).not.toBeNull();
    expect(view.container.querySelector('[data-stub-compact="true"]')).not.toBeNull();
    expect(
      view.container.querySelector(".chapter-product-stage")?.getAttribute("data-compact"),
    ).toBe("true");
  });

  it("lets the measured stage width override a compact media hint", async () => {
    stubMedia(true);
    stubWidth(1000);
    const onSceneChange = vi.fn();
    render(ProductScene, { props: { chapter: "decide", onSceneChange } });
    await settle();

    expect(onSceneChange).toHaveBeenLastCalledWith({
      durationMs: expect.any(Number),
      compact: false,
    });
  });
});

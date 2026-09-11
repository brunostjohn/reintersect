import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HeroPreview from "./HeroPreview.svelte";

vi.mock("$lib/components/homepage/product/ProductCanvas.svelte", async () => {
  const { default: Stub } = await import("./HeroPreviewStub.test.svelte");
  return { default: Stub };
});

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

describe("hero preview layouts", () => {
  beforeEach(() => {
    stubMedia(false);
    vi.stubGlobal("ResizeObserver", StubResizeObserver);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps only the desktop replica once a wide display is measured", async () => {
    stubWidth(1200);
    const view = render(HeroPreview);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(view.container.querySelectorAll("[data-stub-compact]")).toHaveLength(1);
    expect(view.container.querySelector('[data-stub-compact="false"]')).not.toBeNull();
    expect(view.container.querySelector(".hero-product-mobile")).toBeNull();
  });

  it("keeps only the compact replica once a narrow display is measured", async () => {
    stubWidth(360);
    const view = render(HeroPreview);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(view.container.querySelectorAll("[data-stub-compact]")).toHaveLength(1);
    expect(view.container.querySelector('[data-stub-compact="true"]')).not.toBeNull();
    expect(view.container.querySelector(".hero-product-desktop")).toBeNull();
  });

  it("lets the measured width override a compact media hint", async () => {
    stubMedia(true);
    stubWidth(1200);
    const view = render(HeroPreview);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(view.container.querySelector(".hero-product-desktop")).not.toBeNull();
    expect(view.container.querySelector(".hero-product-mobile")).toBeNull();
  });
});

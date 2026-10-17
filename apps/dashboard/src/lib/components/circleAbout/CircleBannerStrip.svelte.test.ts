import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { getRedirectUrl } from "$lib/utils";
import CircleBannerStrip from "./CircleBannerStrip.svelte";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const IMAGE = "circle-1/banner/image";

test("uses the full banner ladder and the supplied slot size in every format", () => {
  const { container } = render(CircleBannerStrip, { image: IMAGE, sizes: "296px" });
  const base = getRedirectUrl("banner", IMAGE);
  const sources = container.querySelectorAll("source");
  const img = container.querySelector("img");

  expect(Array.from(sources, (source) => source.getAttribute("type"))).toEqual([
    "image/avif",
    "image/webp",
  ]);
  for (const source of container.querySelectorAll("source, img")) {
    expect(source.getAttribute("sizes")).toBe("296px");
    expect(source.getAttribute("srcset")).toContain("512w");
    expect(source.getAttribute("srcset")).toContain("1024w");
    expect(source.getAttribute("srcset")).toContain("2048w");
    expect(source.getAttribute("srcset")).toContain(`${base}?w=`);
  }
  expect(img?.getAttribute("src")).toBe(`${base}?w=2048&f=webp`);
});

test("uses the actual panel slot instead of its viewport-based hint", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(512);
  const { container } = render(CircleBannerStrip, { image: IMAGE, sizes: "40vw" });

  for (const source of container.querySelectorAll("source, img")) {
    expect(source.getAttribute("sizes")).toBe("512px");
    expect(source.getAttribute("srcset")).toContain("2048w");
  }
});

test("falls back to the authenticated original, then hides a failed original", async () => {
  const { container } = render(CircleBannerStrip, { image: IMAGE, sizes: "40vw" });
  const variant = container.querySelector("img");

  expect(variant).not.toBeNull();
  if (!variant) return;

  await fireEvent.error(variant);
  const original = container.querySelector("img");

  expect(container.querySelector("picture")).toBeNull();
  expect(original?.getAttribute("src")).toBe(getRedirectUrl("banner", IMAGE));
  expect(original?.hasAttribute("srcset")).toBe(false);
  if (!original) return;

  await fireEvent.error(original);

  expect(container.querySelector("[data-circle-banner]")).toBeNull();
});

test.each([
  "blob:https://app.example.com/preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/banner.png?signature=unchanged",
])("uses a direct source without transforming or rewriting it: %s", (image) => {
  const { container } = render(CircleBannerStrip, { image, sizes: "296px" });
  const img = container.querySelector("img");

  expect(container.querySelector("picture")).toBeNull();
  expect(img?.getAttribute("src")).toBe(image);
  expect(img?.hasAttribute("srcset")).toBe(false);
});

test("restores variants after replacing a failed banner", async () => {
  const { container, rerender } = render(CircleBannerStrip, { image: IMAGE, sizes: "296px" });
  const variant = container.querySelector("img");

  expect(variant).not.toBeNull();
  if (!variant) return;

  await fireEvent.error(variant);
  await rerender({ image: "circle-1/banner/replacement", sizes: "512px" });

  expect(container.querySelector("picture")).not.toBeNull();
  expect(container.querySelector("img")?.getAttribute("sizes")).toBe("512px");
});

test("does not render an empty image", () => {
  const { container } = render(CircleBannerStrip, { image: "", sizes: "296px" });

  expect(container.querySelector("img")).toBeNull();
});

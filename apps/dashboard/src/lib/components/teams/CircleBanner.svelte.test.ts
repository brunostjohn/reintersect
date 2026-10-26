import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { BANNER_SIZES } from "$lib/attachments/imageSources";
import { getRedirectUrl } from "$lib/utils";
import CircleBanner from "./CircleBanner.svelte";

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

const IMAGE = "banners/team-1.png";

test("renders avif and webp sources over the banner ladder", () => {
  const { container } = render(CircleBanner, { props: { image: IMAGE, slug: "design" } });
  const base = getRedirectUrl("banner", IMAGE);
  const sources = container.querySelectorAll("picture > source");
  const img = screen.getByRole("img", { name: "design's banner" });

  expect(Array.from(sources, (source) => source.getAttribute("type"))).toEqual([
    "image/avif",
    "image/webp",
  ]);
  expect(img.getAttribute("src")).toBe(`${base}?w=2048&f=webp`);
  expect(img.getAttribute("srcset")).toContain(`${base}?w=512&f=webp 512w`);
  expect(img.getAttribute("sizes")).toBe(BANNER_SIZES);
});

test("falls back to the bare banner URL when a variant fails", async () => {
  const { container } = render(CircleBanner, { props: { image: IMAGE, slug: "design" } });

  await fireEvent.error(screen.getByRole("img", { name: "design's banner" }));

  const img = screen.getByRole("img", { name: "design's banner" });

  expect(container.querySelector("picture")).toBeNull();
  expect(img.getAttribute("src")).toBe(getRedirectUrl("banner", IMAGE));
  expect(img.hasAttribute("srcset")).toBe(false);
});

test("uses the generated slug banner when the circle has no image", () => {
  const { container } = render(CircleBanner, { props: { image: null, slug: "design" } });
  const img = screen.getByRole("img", { name: "design's banner" });

  expect(container.querySelector("picture")).toBeNull();
  expect(img.getAttribute("src")).toBe("https://avatar.vercel.sh/design");
});

test("uses a settings preview label with the same responsive image", () => {
  render(CircleBanner, { props: { image: IMAGE, slug: "design", alt: "Circle banner" } });

  const img = screen.getByRole("img", { name: "Circle banner" });
  expect(img.getAttribute("srcset")).toContain(
    `${getRedirectUrl("banner", IMAGE)}?w=512&f=webp 512w`,
  );
  expect(img.getAttribute("sizes")).toBe(BANNER_SIZES);
});

test("reports failure when the original banner also fails", async () => {
  const onFallbackError = vi.fn();
  render(CircleBanner, { props: { image: IMAGE, slug: "design", onFallbackError } });

  await fireEvent.error(screen.getByRole("img", { name: "design's banner" }));
  await fireEvent.error(screen.getByRole("img", { name: "design's banner" }));

  expect(onFallbackError).toHaveBeenCalledOnce();
});

test("applies the rendered slot size to every source", () => {
  const sizes = "296px";
  const { container } = render(CircleBanner, { props: { image: IMAGE, slug: "design", sizes } });

  for (const source of container.querySelectorAll("source, img")) {
    expect(source.getAttribute("sizes")).toBe(sizes);
    expect(source.getAttribute("srcset")).toContain("2048w");
  }
});

test("uses the measured width instead of a viewport-sized default in compact slots", () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(448);
  const { container } = render(CircleBanner, { props: { image: IMAGE, slug: "design" } });

  for (const source of container.querySelectorAll("source, img")) {
    expect(source.getAttribute("sizes")).toBe("448px");
  }
});

test.each([
  "blob:https://app.example.com/banner-preview",
  "data:image/png;base64,AAAA",
  "https://images.example.com/banner.png?signature=unchanged",
])("preserves a direct banner source: %s", (image) => {
  const { container } = render(CircleBanner, { props: { image, slug: "design" } });
  const img = screen.getByRole("img", { name: "design's banner" });

  expect(container.querySelector("picture")).toBeNull();
  expect(img.getAttribute("src")).toBe(image);
  expect(img.hasAttribute("srcset")).toBe(false);
});

test("retries variants when the stored banner changes", async () => {
  const { container, rerender } = render(CircleBanner, { props: { image: IMAGE, slug: "design" } });

  await fireEvent.error(screen.getByRole("img", { name: "design's banner" }));
  await rerender({ image: "banners/replacement.png", slug: "design" });

  expect(container.querySelector("picture")).not.toBeNull();
  expect(screen.getByRole("img").getAttribute("srcset")).toContain("replacement.png?w=2048");
});

test("evicts a failed generated banner and preserves the fallback callback", async () => {
  const remove = vi.fn().mockResolvedValue(true);
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ delete: remove }) });
  const onFallbackError = vi.fn();
  render(CircleBanner, { props: { image: null, slug: "design", onFallbackError } });
  await fireEvent.error(screen.getByRole("img", { name: "design's banner" }));
  await vi.waitFor(() => expect(remove).toHaveBeenCalledWith("https://avatar.vercel.sh/design"));
  expect(onFallbackError).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

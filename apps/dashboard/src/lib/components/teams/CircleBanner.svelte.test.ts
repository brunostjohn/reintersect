import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test } from "vitest";
import { BANNER_SIZES } from "$lib/attachments/imageSources";
import { getRedirectUrl } from "$lib/utils";
import CircleBanner from "./CircleBanner.svelte";

afterEach(() => {
  cleanup();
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

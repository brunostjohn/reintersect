// @vitest-environment jsdom

import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { galleryImageLoadWindow, hasImageDimensions, prepareGalleryImage } from "./dimensions.ts";

const item = () => ({
  key: "image",
  element: document.createElement("div"),
  scope: "images",
  src: "https://example.com/image.png",
  alt: "",
  width: 0,
  height: 0,
});

const mockImage = () => {
  const image = document.createElement("img");
  vi.stubGlobal(
    "Image",
    vi.fn(function MockImage() {
      return image;
    }),
  );
  return image;
};

afterEach(() => vi.unstubAllGlobals());

describe("gallery dimensions", () => {
  it("bounds dimension work to the active image and its immediate neighbors", () => {
    const images = [0, 1, 2, 3, 4].map((key) => ({ ...item(), key: String(key) }));

    expect(galleryImageLoadWindow(images, 2).map(({ key }) => key)).toEqual(["2", "1", "3"]);
    expect(galleryImageLoadWindow(images, 0).map(({ key }) => key)).toEqual(["0", "4", "1"]);
    expect(galleryImageLoadWindow(images, -1)).toEqual([]);
    expect(galleryImageLoadWindow(images.slice(0, 1), 0)).toHaveLength(1);
    expect(galleryImageLoadWindow(images.slice(0, 2), 0).map(({ key }) => key)).toEqual(["0", "1"]);
  });

  it("accepts only finite positive dimensions", () => {
    expect(hasImageDimensions({ ...item(), width: 1, height: 1 })).toBe(true);
    expect(hasImageDimensions({ ...item(), width: 0, height: 1 })).toBe(false);
    expect(hasImageDimensions({ ...item(), width: Number.NaN, height: 1 })).toBe(false);
    expect(hasImageDimensions({ ...item(), width: Number.POSITIVE_INFINITY, height: 1 })).toBe(
      false,
    );
  });

  it("uses known dimensions without starting another image load", async () => {
    const image = mockImage();
    const known = { ...item(), width: 1200, height: 900 };
    expect(await Effect.runPromise(prepareGalleryImage(known))).toEqual(known);
    expect(image.hasAttribute("src")).toBe(false);
  });

  it("resolves missing dimensions before handing an image to PhotoSwipe", async () => {
    const image = mockImage();
    Object.defineProperties(image, {
      naturalWidth: { value: 1600 },
      naturalHeight: { value: 1200 },
    });
    const fiber = Effect.runFork(prepareGalleryImage(item()));
    await vi.waitFor(() => expect(image.onload).not.toBeNull());
    image.dispatchEvent(new Event("load"));
    const result = await Effect.runPromise(Fiber.join(fiber));
    expect(result).toMatchObject({ width: 1600, height: 1200 });
  });

  it("returns a recoverable error slide for a broken image", async () => {
    const image = mockImage();
    const fiber = Effect.runFork(prepareGalleryImage(item()));
    await vi.waitFor(() => expect(image.onerror).not.toBeNull());
    image.dispatchEvent(new Event("error"));
    const result = await Effect.runPromise(Fiber.join(fiber));
    expect(result).toMatchObject({ failed: true, width: 1, height: 1 });
  });

  it("removes listeners and cancels the image request when the viewer closes", async () => {
    const image = mockImage();
    const fiber = Effect.runFork(prepareGalleryImage(item()));
    await vi.waitFor(() => expect(image.onload).not.toBeNull());
    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
    expect(image.hasAttribute("src")).toBe(false);
  });
});

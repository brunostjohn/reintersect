// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { gallerySlide, reconcileGalleryImages, sameGallerySlide } from "./slides.ts";

const image = (key = "image") => ({
  key,
  element: document.createElement("div"),
  src: "https://example.com/image.png",
  alt: "Image",
  width: 1600,
  height: 1200,
});

describe("gallery slide reconciliation", () => {
  it("preserves resolved dimensions without resetting unchanged slides", () => {
    const previous = [image("first"), image("second")];
    const next = previous.map((item, index) => ({
      ...item,
      width: index === 0 ? 0 : 2000,
      height: index === 0 ? 0 : 1500,
    }));
    const reconciled = reconcileGalleryImages(next, previous);

    expect(sameGallerySlide(reconciled[0], previous[0])).toBe(true);
    expect(sameGallerySlide(reconciled[1], previous[1])).toBe(false);
  });

  it("does not reuse dimensions after an image source changes", () => {
    const previous = image();
    const next = { ...previous, src: "https://example.com/other.png", width: 0, height: 0 };

    expect(reconcileGalleryImages([next], [previous])[0]).toEqual(next);
  });

  it("preserves dimensions for repeated URLs by occurrence key", () => {
    const previous = [
      { ...image("first"), width: 100, height: 200 },
      { ...image("second"), width: 300, height: 400 },
    ];
    const next = previous.map((item) => ({ ...item, width: 0, height: 0 }));

    expect(
      reconcileGalleryImages(next, previous).map(({ width, height }) => [width, height]),
    ).toEqual([
      [100, 200],
      [300, 400],
    ]);
  });

  it("uses a loaded inline image for the placeholder", () => {
    const item = image();
    const thumbnail = document.createElement("img");
    thumbnail.src = item.src;
    Object.defineProperties(thumbnail, {
      complete: { value: true },
      naturalWidth: { value: 1600 },
    });
    item.element.append(thumbnail);

    expect(gallerySlide(item)).toMatchObject({ src: item.src, msrc: item.src });
  });
});

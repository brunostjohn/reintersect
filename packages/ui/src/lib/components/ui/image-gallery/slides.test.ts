// @vitest-environment jsdom

import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  gallerySlide,
  reconcileGalleryImages,
  revealsPlaceholder,
  sameGallerySlide,
  sameSlideView,
} from "./slides.ts";

const image = (key = "image") => ({
  key,
  element: document.createElement("div"),
  scope: "images",
  src: "https://example.com/image.png",
  alt: "Image",
  width: 1600,
  height: 1200,
});

const page = (index: number) => ({
  ...image(`page-${index}`),
  src: `blob:page-${index}`,
  document: {
    fileId: "file",
    fileName: "file.pdf",
    kind: "pdf" as const,
    page: index,
    pageCount: 2,
  },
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

  it("builds a DOM slide that carries its mount function", () => {
    const mountSlide = () => () => {};
    const item = { ...image(), src: "", content: "dom" as const, mountSlide };

    expect(gallerySlide(item)).toEqual({
      type: "dom",
      width: 1600,
      height: 1200,
      mountSlide,
      alt: "Image",
      thumbCropped: false,
    });
  });

  it("renders an image without a source or dimensions as an empty slide", () => {
    expect(gallerySlide({ ...image(), src: "" })).toEqual({ html: "" });
    expect(gallerySlide({ ...image(), width: 0, height: 0 })).toEqual({ html: "" });
  });

  it("uses the page thumbnail as the placeholder for rendered document pages", () => {
    const item = { ...page(1), thumbnailSrc: "https://example.com/thumb.png" };

    expect(gallerySlide(item)).toMatchObject({
      src: item.src,
      msrc: "https://example.com/thumb.png",
      thumbCropped: true,
    });
  });

  it("shows the card snapshot as an image slide until the page renders", () => {
    const item = { ...page(0), src: "", placeholderSrc: "blob:snapshot" };

    expect(gallerySlide(item)).toEqual({
      src: "blob:snapshot",
      msrc: "blob:snapshot",
      width: 1600,
      height: 1200,
      alt: "Image",
      thumbCropped: true,
    });
  });

  it("falls back to the strip thumbnail for later unrendered pages", () => {
    const item = { ...page(1), src: "", thumbnailSrc: "blob:strip" };

    expect(gallerySlide(item)).toMatchObject({ src: "blob:strip", msrc: "blob:strip" });
  });

  it("shows a page-shaped slide without text when a page has nothing to show yet", () => {
    const slide = gallerySlide({ ...page(1), src: "" });
    const host = document.createElement("div");

    expect(slide).toMatchObject({ type: "dom", width: 1600, height: 1200, thumbCropped: true });
    const dispose = slide.mountSlide?.(host);
    expect(host.querySelector(".image-gallery-pending-page")).not.toBeNull();
    expect(host.textContent).toBe("");
    dispose?.();
    expect(host.childElementCount).toBe(0);
  });

  it("reveals a rendered page over its placeholder only when the page shape is unchanged", () => {
    const placeholder = gallerySlide({ ...page(0), src: "", placeholderSrc: "blob:snapshot" });
    const rendered = gallerySlide({ ...page(0), width: 3200, height: 2400 });
    const reshaped = gallerySlide({ ...page(0), width: 1200, height: 1600 });

    expect(revealsPlaceholder(placeholder, rendered)).toBe(true);
    expect(revealsPlaceholder(placeholder, reshaped)).toBe(false);
    expect(revealsPlaceholder(rendered, rendered)).toBe(false);
  });

  it("treats a thumbnail arriving on a rendered page as the same view", () => {
    const rendered = gallerySlide(page(0));
    const withThumbnail = gallerySlide({ ...page(0), thumbnailSrc: "blob:strip" });

    expect(sameSlideView(rendered, withThumbnail)).toBe(true);
    expect(sameSlideView(rendered, gallerySlide({ ...page(0), src: "blob:other" }))).toBe(false);
  });

  it("treats a revision or thumbnail change as a different slide and ignores function fields", () => {
    const base = { ...image(), revision: "1", render: () => Effect.void };

    expect(sameGallerySlide(base, { ...base, render: () => Effect.void })).toBe(true);
    expect(sameGallerySlide(base, { ...base, revision: "2" })).toBe(false);
    expect(sameGallerySlide(base, { ...base, thumbnailSrc: "https://example.com/t.png" })).toBe(
      false,
    );
    expect(sameGallerySlide(base, { ...base, placeholderSrc: "blob:snapshot" })).toBe(false);
  });
});

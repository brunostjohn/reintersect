// @vitest-environment jsdom

import type { GalleryImage } from "./types.ts";
import { flushSync } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageGallery } from "./context.svelte.ts";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const registerImage = (gallery: ImageGallery) => {
  const element = document.createElement("div");
  document.body.append(element);
  const image = { src: "https://example.com/image.png", alt: "Image", width: 1600, height: 1200 };
  const remove = gallery.attach(() => image)(element);
  flushSync();
  return { element, image, remove };
};

const loadedThumbnail = (src: string, width = 800, height = 600) => {
  const thumbnail = document.createElement("img");
  thumbnail.src = src;
  Object.defineProperties(thumbnail, {
    complete: { value: true, configurable: true },
    naturalWidth: { value: width, configurable: true },
    naturalHeight: { value: height, configurable: true },
  });
  return thumbnail;
};

describe("image gallery registration", () => {
  it("preserves generic image fields and uses a thumbnail already loaded at attachment", () => {
    interface ExtendedImage extends GalleryImage {
      fileId: string;
    }

    const gallery = new ImageGallery<ExtendedImage>("agent_chat");
    const element = document.createElement("div");
    const thumbnail = loadedThumbnail("https://example.com/image.png");
    element.append(thumbnail);
    gallery.attach(() => ({
      src: thumbnail.src,
      alt: "Image",
      width: 20,
      height: 10,
      fileId: "file-id",
    }))(element);

    expect(gallery.images[0]).toMatchObject({
      src: thumbnail.src,
      width: 800,
      height: 600,
      fileId: "file-id",
    });
  });

  it("updates fallback dimensions after a non-bubbling thumbnail load", () => {
    const gallery = new ImageGallery("read_only");
    const { element } = registerImage(gallery);
    expect(gallery.images[0]).toMatchObject({ width: 1600, height: 1200 });
    const thumbnail = loadedThumbnail("https://example.com/image.png");
    element.append(thumbnail);
    thumbnail.dispatchEvent(new Event("load"));
    flushSync();

    expect(gallery.images[0]).toMatchObject({ width: 800, height: 600 });
  });

  it("retains measured dimensions by image source", () => {
    const gallery = new ImageGallery("read_only");
    const sources = new SvelteMap([["src", "https://example.com/image.png"]]);
    const element = document.createElement("div");
    const thumbnail = loadedThumbnail("https://example.com/image.png");
    element.append(thumbnail);
    gallery.attach(() => ({
      src: sources.get("src") ?? "",
      alt: "Image",
      width: 30,
      height: 20,
    }))(element);
    expect(gallery.images[0]).toMatchObject({ width: 800, height: 600 });

    sources.set("src", "https://example.com/replacement.png");
    flushSync();
    expect(gallery.images[0]).toMatchObject({ width: 30, height: 20 });

    thumbnail.src = "https://example.com/replacement.png";
    Object.defineProperties(thumbnail, {
      naturalWidth: { value: 300 },
      naturalHeight: { value: 200 },
    });
    thumbnail.dispatchEvent(new Event("load"));
    flushSync();
    expect(gallery.images[0]).toMatchObject({ width: 300, height: 200 });

    sources.set("src", "https://example.com/image.png");
    flushSync();
    expect(gallery.images[0]).toMatchObject({ width: 800, height: 600 });
  });

  it("keeps repeated images as separate occurrences and orders them by document position", () => {
    const gallery = new ImageGallery("read_only");
    const first = document.createElement("div");
    const second = document.createElement("div");
    document.body.append(first, second);
    const image = { src: "https://example.com/test.png", alt: "", width: 100, height: 100 };
    const firstRegistration = gallery.attach(() => image);
    const secondRegistration = gallery.attach(() => image);
    secondRegistration(second);
    firstRegistration(first);

    expect(gallery.images.map((item) => item.element)).toEqual([first, second]);
    expect(gallery.images[0]?.key).not.toBe(gallery.images[1]?.key);
  });

  it("updates image order when attached elements reorder", async () => {
    const gallery = new ImageGallery("read_only");
    const parent = document.createElement("div");
    const firstWrapper = document.createElement("div");
    const secondWrapper = document.createElement("div");
    const first = document.createElement("div");
    const second = document.createElement("div");
    document.body.append(parent);
    firstWrapper.append(first);
    secondWrapper.append(second);
    parent.append(firstWrapper, secondWrapper);
    const image = { src: "https://example.com/test.png", alt: "", width: 100, height: 100 };
    gallery.attach(() => image)(first);
    gallery.attach(() => image)(second);
    expect(gallery.images.map((item) => item.element)).toEqual([first, second]);

    parent.append(secondWrapper, firstWrapper);

    await vi.waitFor(() =>
      expect(gallery.images.map((item) => item.element)).toEqual([second, first]),
    );
  });

  it("does not let an obsolete attachment cleanup delete a replacement", () => {
    const gallery = new ImageGallery("read_only");
    const image = () => ({
      src: "https://example.com/image.png",
      alt: "Image",
      width: 1600,
      height: 1200,
    });
    const oldElement = document.createElement("div");
    const replacementElement = document.createElement("div");
    document.body.append(oldElement, replacementElement);
    const registration = gallery.attach(image);
    const removeOld = registration(oldElement);
    registration(replacementElement);
    removeOld();
    flushSync();

    expect(gallery.images[0]?.element).toBe(replacementElement);
  });

  it("tracks open requests and closes them", () => {
    const gallery = new ImageGallery("editor");
    const button = document.createElement("button");
    document.body.append(button);
    const registration = gallery.attach(() => ({
      src: "https://example.com/image.png",
      alt: "Image",
      width: 100,
      height: 100,
    }));
    registration(button);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));

    expect(gallery.request).toMatchObject({
      key: gallery.images[0]?.key,
      opener: button,
      keyboard: true,
      source: "editor",
    });

    gallery.close();
    expect(gallery.request).toBeUndefined();
  });
});

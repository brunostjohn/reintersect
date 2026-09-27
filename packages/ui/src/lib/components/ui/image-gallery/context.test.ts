// @vitest-environment jsdom

import type { GalleryImage } from "./types.ts";
import { flushSync } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageGallery } from "./context.svelte.ts";
import { GalleryDirectory } from "./directory.svelte.ts";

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

  it("scopes a document's pages to its own viewer session in page order", () => {
    const gallery = new ImageGallery("read_only");
    const { element: imageElement } = registerImage(gallery);
    const card = document.createElement("button");
    document.body.append(card);
    const page = (index: number) => ({
      src: index === 1 ? "" : `https://example.com/page-${index}.png`,
      alt: `Page ${index + 1}`,
      width: 600,
      height: 800,
    });
    gallery.attachDocument(() => [page(0), page(1), page(2)])(card);
    flushSync();

    expect(gallery.images.map((item) => item.element)).toEqual([imageElement]);
    expect(gallery.images[0]?.scope).toBe("images");

    card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    const { request } = gallery;
    expect(request?.scope).toBe(request?.key);
    expect(gallery.images.map(({ key, alt, element }) => ({ key, alt, element }))).toEqual([
      { key: request?.key, alt: "Page 1", element: card },
      { key: `${request?.key}:1`, alt: "Page 2", element: card },
      { key: `${request?.key}:2`, alt: "Page 3", element: card },
    ]);
    expect(gallery.images.every((item) => item.scope === request?.scope)).toBe(true);

    gallery.close();
    expect(gallery.images.map((item) => item.element)).toEqual([imageElement]);
  });

  it("carries the card snapshot as the first page placeholder", () => {
    const gallery = new ImageGallery("read_only");
    const card = document.createElement("button");
    document.body.append(card);
    gallery.attachDocument(() => [
      {
        src: "",
        placeholderSrc: "blob:snapshot",
        alt: "Page 1",
        width: 600,
        height: 800,
      },
      { src: "", alt: "Page 2", width: 600, height: 800 },
    ])(card);
    card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));

    expect(gallery.images.map((item) => item.placeholderSrc)).toEqual(["blob:snapshot", undefined]);
  });

  it("keeps image sessions scoped to images when a document is registered", () => {
    const gallery = new ImageGallery("read_only");
    const card = document.createElement("div");
    document.body.append(card);
    gallery.attachDocument(() => [
      { src: "https://example.com/page-0.png", alt: "Page 1", width: 600, height: 800 },
    ])(card);
    const button = document.createElement("button");
    document.body.append(button);
    gallery.attach(() => ({
      src: "https://example.com/image.png",
      alt: "Image",
      width: 100,
      height: 100,
    }))(button);
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));

    expect(gallery.request?.scope).toBe("images");
    expect(gallery.images.map((item) => item.element)).toEqual([button]);
  });
});

const documentPages = (fileId: string, count: number) =>
  globalThis.Array.from({ length: count }, (_, index) => ({
    src: `https://example.com/${fileId}-${index}.png`,
    alt: `Page ${index + 1}`,
    width: 600,
    height: 800,
    document: {
      fileId,
      fileName: `${fileId}.pdf`,
      kind: "pdf" as const,
      page: index,
      pageCount: count,
    },
  }));

const registerDocument = (gallery: ImageGallery, fileId: string, count = 3) => {
  const card = document.createElement("div");
  document.body.append(card);
  const remove = gallery.attachDocument(() => documentPages(fileId, count))(card);
  flushSync();
  return { card, remove };
};

describe("opening a registered file by id", () => {
  it("opens the 1-based page of a registered document without a click", () => {
    const gallery = new ImageGallery("read_only");
    registerImage(gallery);
    const { card } = registerDocument(gallery, "report");

    expect(gallery.openDocument({ fileId: "report", page: 2 })).toBe(true);
    expect(gallery.request).toMatchObject({
      opener: card,
      keyboard: false,
      source: "read_only",
      scope: gallery.request?.key.split(":")[0],
    });
    expect(gallery.request?.key.endsWith(":1")).toBe(true);
    expect(gallery.images.map((item) => item.alt)).toEqual(["Page 1", "Page 2", "Page 3"]);
  });

  it("opens the first page when no page or an unknown page is asked for", () => {
    const gallery = new ImageGallery("read_only");
    registerDocument(gallery, "report");

    expect(gallery.openDocument({ fileId: "report" })).toBe(true);
    const first = gallery.request?.key;
    expect(first?.includes(":")).toBe(false);

    gallery.close();
    expect(gallery.openDocument({ fileId: "report", page: 40 })).toBe(true);
    expect(gallery.request?.key).toBe(first);
  });

  it("matches an image by its own file id and reports nothing for an unknown file", () => {
    const gallery = new ImageGallery("read_only");
    const button = document.createElement("button");
    document.body.append(button);
    gallery.attach(() => ({
      src: "https://example.com/image.png",
      alt: "Image",
      width: 100,
      height: 100,
      fileId: "photo",
    }))(button);

    expect(gallery.openDocument({ fileId: "missing" })).toBe(false);
    expect(gallery.request).toBeUndefined();
    expect(gallery.openDocument({ fileId: "photo", page: 1 })).toBe(true);
    expect(gallery.request).toMatchObject({ opener: button, scope: "images" });
  });

  it("tracks whether a file is registered as cards mount and unmount", () => {
    const gallery = new ImageGallery("read_only");
    expect(gallery.hasFile("report")).toBe(false);

    const { remove } = registerDocument(gallery, "report");
    expect(gallery.hasFile("report")).toBe(true);

    remove();
    flushSync();
    expect(gallery.hasFile("report")).toBe(false);
  });
});

describe("gallery motion", () => {
  it("carries a settle attachment's motion from a click and from openDocument", () => {
    const gallery = new ImageGallery("agent_chat");
    const tile = document.createElement("button");
    document.body.append(tile);
    gallery.attachDocument(() => documentPages("sample", 2), { motion: "settle" })(tile);
    flushSync();

    tile.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(gallery.request?.motion).toBe("settle");

    gallery.close();
    expect(gallery.openDocument({ fileId: "sample", page: 2 })).toBe(true);
    expect(gallery.request?.motion).toBe("settle");
  });

  it("zooms by default from a click and from openDocument", () => {
    const gallery = new ImageGallery("read_only");
    const { card } = registerDocument(gallery, "report");

    card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    expect(gallery.request?.motion).toBe("zoom");

    gallery.close();
    expect(gallery.openDocument({ fileId: "report" })).toBe(true);
    expect(gallery.request?.motion).toBe("zoom");
  });
});

describe("gallery directory", () => {
  it("locates a file across joined galleries until the gallery leaves", () => {
    const directory = new GalleryDirectory();
    const first = new ImageGallery("read_only");
    const second = new ImageGallery("read_only");
    directory.join(first);
    const leave = directory.join(second);
    registerDocument(second, "report");

    const located = directory.locate({ fileId: "report", page: 3 });
    expect(located._tag).toBe("Some");
    if (located._tag === "Some") {
      expect(located.value.gallery).toBe(second);
      expect(located.value.item.document?.page).toBe(2);
    }

    leave();
    expect(directory.locate({ fileId: "report" })._tag).toBe("None");
  });
});

// @vitest-environment jsdom

import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import type { ImageAttributes } from "./types.ts";
import { flushSync } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachmentVariantUrl } from "#svelte/nodes/image/pictureSources.ts";
import { ImageGallery } from "./context.svelte.ts";
import { resolveGalleryImage } from "./image.ts";

const MEDIA: MediaAdapter = {
  variantUrl: attachmentVariantUrl,
  imageUrl: () => undefined,
  fileUrl: () => undefined,
  fileContent: "api",
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const attachAttributes = (gallery: ImageGallery, attributes: () => ImageAttributes) =>
  gallery.attach(() => resolveGalleryImage(attributes(), MEDIA));

const registerImage = (gallery: ImageGallery) => {
  const element = document.createElement("div");
  document.body.append(element);
  const image = { src: "https://example.com/image.png", alt: "Image", width: 1600, height: 1200 };
  const remove = attachAttributes(gallery, () => image)(element);
  flushSync();
  return { element, image, remove };
};

const loadedThumbnail = (src: string) => {
  const thumbnail = document.createElement("img");
  thumbnail.src = src;
  Object.defineProperties(thumbnail, {
    complete: { value: true, configurable: true },
    naturalWidth: { value: 800, configurable: true },
    naturalHeight: { value: 600, configurable: true },
  });
  return thumbnail;
};

describe("document image galleries", () => {
  it("resolves raw attributes and uses a thumbnail already loaded at attachment", () => {
    const gallery = new ImageGallery("read_only");
    const element = document.createElement("div");
    const thumbnail = loadedThumbnail("https://example.com/image.png");
    element.append(thumbnail);
    attachAttributes(gallery, () => ({ src: thumbnail.src, width: 20, height: 10 }))(element);

    expect(gallery.images[0]).toMatchObject({ src: thumbnail.src, width: 800, height: 600 });
  });

  it("does not apply old thumbnail dimensions after the image source changes", () => {
    const gallery = new ImageGallery("read_only");
    const sources = new SvelteMap([["src", "https://example.com/image.png"]]);
    const element = document.createElement("div");
    const thumbnail = loadedThumbnail("https://example.com/image.png");
    element.append(thumbnail);
    attachAttributes(gallery, () => ({ src: sources.get("src"), width: 30, height: 20 }))(element);
    expect(gallery.images[0]).toMatchObject({ width: 800, height: 600 });

    sources.set("src", "https://example.com/replacement.png");
    flushSync();
    expect(gallery.images[0]).toMatchObject({ width: 30, height: 20 });
    thumbnail.dispatchEvent(new Event("load"));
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
  });

  it("releases thumbnail load tracking when an occurrence unmounts", () => {
    const gallery = new ImageGallery("read_only");
    const { element, remove } = registerImage(gallery);
    const removeListener = vi.spyOn(element, "removeEventListener");
    remove();
    flushSync();

    expect(removeListener).toHaveBeenCalledWith("load", expect.any(Function), true);
    expect(gallery.images).toHaveLength(0);
  });
  it("keeps repeated images as separate occurrences and removes only the deleted block", () => {
    const gallery = new ImageGallery("read_only");
    const first = registerImage(gallery);
    registerImage(gallery);
    const [firstKey, secondKey] = gallery.images.map((image) => image.key);
    expect(firstKey).not.toBe(secondKey);

    first.remove();
    flushSync();
    expect(gallery.images.map((image) => image.key)).toEqual([secondKey]);
  });

  it("isolates post, reply, and editor registrations", () => {
    const post = new ImageGallery("read_only");
    const reply = new ImageGallery("read_only");
    const editor = new ImageGallery("editor");
    registerImage(post);
    registerImage(reply);
    registerImage(editor);

    expect(post.images).toHaveLength(1);
    expect(reply.images).toHaveLength(1);
    expect(editor.images).toHaveLength(1);
  });

  it("does not send external-image IDs to the uploaded-file download API", () => {
    expect(
      resolveGalleryImage({ id: "random-node-id", src: "https://example.com/image.png" }, MEDIA)
        ?.fileId,
    ).toBeUndefined();
    expect(resolveGalleryImage({ id: "node-id", src: "uploadedfile123" }, MEDIA)?.fileId).toBe(
      "uploadedfile123",
    );
    expect(resolveGalleryImage({ src: "javascript:alert(1)" }, MEDIA)).toBeUndefined();
  });

  it("slides uploaded files at the viewer width and strips them at the thumbnail width", () => {
    const image = resolveGalleryImage({ src: "uploadedfile123", title: "photo one.png" }, MEDIA);

    expect(image?.fileId).toBe("uploadedfile123");
    expect(new URL(image?.src ?? "").searchParams.get("w")).toBe("2560");
    expect(new URL(image?.thumbnailSrc ?? "").searchParams.get("w")).toBe("320");
    expect(new URL(image?.src ?? "").pathname).toMatch(
      /\/asset\/image\/uploadedfile123\/photo%20one\.png$/,
    );
  });

  it("omits the title segment and the thumbnail source where they do not apply", () => {
    expect(
      new URL(resolveGalleryImage({ src: "uploadedfile123" }, MEDIA)?.src ?? "").pathname,
    ).toMatch(/\/asset\/image\/uploadedfile123$/);
    expect(
      resolveGalleryImage({ src: "https://example.com/image.png" }, MEDIA)?.thumbnailSrc,
    ).toBeUndefined();
  });

  it("slides uploads through the media adapter and leaves them out without one", () => {
    const media: MediaAdapter = {
      ...MEDIA,
      variantUrl: ({ fileUploadId, width }) =>
        `https://assets.example.test/${fileUploadId}/${width}`,
    };

    expect(resolveGalleryImage({ src: "uploadedfile123" }, media)).toMatchObject({
      src: "https://assets.example.test/uploadedfile123/2560",
      thumbnailSrc: "https://assets.example.test/uploadedfile123/320",
    });
    expect(resolveGalleryImage({ src: "uploadedfile123" }, undefined)).toBeUndefined();
    expect(resolveGalleryImage({ src: "https://example.com/a.png" }, undefined)?.src).toBe(
      "https://example.com/a.png",
    );
  });
});

describe("opening a file by id", () => {
  it("opens a registered upload by the file id resolved from its source", () => {
    const gallery = new ImageGallery("read_only");
    const element = document.createElement("div");
    document.body.append(element);
    attachAttributes(gallery, () => ({ src: "file1", width: 20, height: 10 }))(element);
    flushSync();

    expect(gallery.hasFile("file1")).toBe(true);
    expect(gallery.find({ fileId: "file1" })?.element).toBe(element);
    expect(gallery.openDocument({ fileId: "file2" })).toBe(false);
    expect(gallery.openDocument({ fileId: "file1" })).toBe(true);
    expect(gallery.request).toMatchObject({ opener: element, keyboard: false, scope: "images" });
  });
});

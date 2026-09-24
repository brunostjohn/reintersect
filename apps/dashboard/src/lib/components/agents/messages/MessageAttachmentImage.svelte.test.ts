import type { AgentGalleryImage } from "$lib/components/agents/mdx/lightbox/types";
import { attachmentThumbUrl, attachmentViewerUrl } from "@reintersect/tiptap-svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageAttachmentImage from "./MessageAttachmentImage.svelte";

const gallery = vi.hoisted(() => ({
  image: undefined as (() => AgentGalleryImage | undefined) | undefined,
}));

vi.mock("$lib/components/agents/mdx/lightbox/context", () => ({
  useImageGallery: () => ({
    attach: (image: () => AgentGalleryImage | undefined) => {
      gallery.image = image;

      return () => undefined;
    },
  }),
}));

const view = {
  fileUploadId: "first",
  fileName: "image.png",
  mimeType: "image/png",
  fileSize: 128,
  previewUrl: "blob:first",
  downloadable: true,
};

afterEach(() => {
  cleanup();
  gallery.image = undefined;
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

describe("MessageAttachmentImage", () => {
  it("loads the thumbnail rung for a downloadable attachment", () => {
    render(MessageAttachmentImage, {
      view: { ...view, previewUrl: undefined },
      ondownload: vi.fn(),
    });

    expect(screen.getByAltText("image.png").getAttribute("src")).toBe(
      attachmentThumbUrl({ fileUploadId: "first", title: "image.png" }),
    );
  });

  it("prefers the local preview over the thumbnail rung", () => {
    render(MessageAttachmentImage, { view, ondownload: vi.fn() });

    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:first");
  });

  it("probes the thumbnail rung before releasing the local preview", async () => {
    const sources: string[] = [];
    HTMLImageElement.prototype.decode = function recordDecode(this: HTMLImageElement) {
      sources.push(this.src);

      return Promise.resolve();
    };
    const onsettled = vi.fn();
    render(MessageAttachmentImage, { view, ondownload: vi.fn(), onsettled });

    await Promise.resolve();
    await Promise.resolve();

    expect(sources).toEqual([attachmentThumbUrl({ fileUploadId: "first", title: "image.png" })]);
    expect(onsettled).toHaveBeenCalledWith("first");
  });

  it("hands the lightbox the viewer rung with known dimensions and blurhash", () => {
    render(MessageAttachmentImage, {
      view: {
        ...view,
        previewUrl: undefined,
        width: 1600,
        height: 900,
        blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      },
      ondownload: vi.fn(),
    });

    expect(gallery.image?.()).toEqual({
      src: attachmentViewerUrl({ fileUploadId: "first", title: "image.png" }),
      thumbnailSrc: attachmentThumbUrl({ fileUploadId: "first", title: "image.png" }),
      alt: "image.png",
      width: 1600,
      height: 900,
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
    });
  });

  it("leaves dimensions for the lightbox to probe when they are unknown", () => {
    render(MessageAttachmentImage, { view, ondownload: vi.fn() });

    expect(gallery.image?.()).toMatchObject({
      src: "blob:first",
      thumbnailSrc: "blob:first",
      width: 0,
      height: 0,
    });
  });

  it("does not revoke a preview from a decode that finishes after unmount", async () => {
    const decoded = Promise.withResolvers<void>();
    HTMLImageElement.prototype.decode = () => decoded.promise;
    const onsettled = vi.fn();
    const component = render(MessageAttachmentImage, {
      view,
      ondownload: vi.fn(),
      onsettled,
    });

    component.unmount();
    decoded.resolve();
    await decoded.promise;
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
  });

  it("ignores a stale decode after optimistic rollback removes downloadability", async () => {
    const decoded = Promise.withResolvers<void>();
    HTMLImageElement.prototype.decode = () => decoded.promise;
    const onsettled = vi.fn();
    const component = render(MessageAttachmentImage, {
      view,
      ondownload: vi.fn(),
      onsettled,
    });

    await component.rerender({ view: { ...view, downloadable: false } });
    decoded.resolve();
    await decoded.promise;
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:first");
  });

  it("retains its local preview when the final image fails to decode", async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error("unavailable"));
    const onsettled = vi.fn();
    render(MessageAttachmentImage, { view, ondownload: vi.fn(), onsettled });

    await Promise.resolve();
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:first");
  });

  it("does not carry an image error into a replacement source", async () => {
    const component = render(MessageAttachmentImage, {
      view: { ...view, downloadable: false },
      ondownload: vi.fn(),
    });
    await fireEvent.error(screen.getByAltText("image.png"));
    await component.rerender({
      view: { ...view, downloadable: false, previewUrl: "blob:replacement" },
    });

    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:replacement");
  });
});

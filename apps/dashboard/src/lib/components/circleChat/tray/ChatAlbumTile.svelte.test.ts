import type { AgentGalleryImage } from "$lib/components/agents/mdx/lightbox/types";
import type { MessageAttachmentView } from "$lib/components/agents/model";
import {
  attachmentThumbUrl,
  attachmentVariantUrl,
  attachmentViewerUrl,
  buildAttachmentPictureSources,
} from "@reintersect/tiptap-svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatAlbumTile from "./ChatAlbumTile.svelte";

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

const view: MessageAttachmentView = {
  fileUploadId: "albumimage",
  fileName: "screenshot.png",
  mimeType: "image/png",
  fileSize: 590_655,
  downloadable: true,
  width: 1920,
  height: 1080,
};

const asset = { fileUploadId: view.fileUploadId, title: view.fileName };

beforeEach(() => {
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  gallery.image = undefined;
});

describe("ChatAlbumTile", () => {
  it("offers larger variants instead of stretching a fixed 320px thumbnail", () => {
    render(ChatAlbumTile, { view });

    const image = screen.getByAltText(view.fileName);

    expect(image.getAttribute("src")).toBe(attachmentThumbUrl(asset));
    expect(image.getAttribute("srcset")).toBe(
      buildAttachmentPictureSources({
        ...asset,
        variantUrl: attachmentVariantUrl,
        width: view.width,
        sizes: "448px",
      }).srcset,
    );
    expect(image.getAttribute("srcset")).toContain("w=1536&f=webp 1536w");
    expect(image.getAttribute("sizes")).toBe("448px");
    expect(image.getAttribute("loading")).toBe("lazy");
  });

  it("keeps local previews out of the remote variant ladder", () => {
    render(ChatAlbumTile, { view: { ...view, previewUrl: "blob:album-preview" } });

    const image = screen.getByAltText(view.fileName);

    expect(image.getAttribute("src")).toBe("blob:album-preview");
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.hasAttribute("sizes")).toBe(false);
  });

  it("accounts for panoramic source pixels cropped into a square tile", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(224);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(224);
    render(ChatAlbumTile, { view: { ...view, width: 3200, height: 400 } });

    const image = screen.getByAltText(view.fileName);

    await waitFor(() => expect(image.getAttribute("sizes")).toBe("1792px"));
    expect(image.getAttribute("srcset")).toContain("w=2560&f=webp 2560w");
  });

  it("switches from an optimistic preview to responsive variants after upload", async () => {
    const component = render(ChatAlbumTile, {
      view: { ...view, previewUrl: "blob:uploading-album", downloadable: false },
    });

    await component.rerender({ view });

    const image = screen.getByAltText(view.fileName);

    expect(image.getAttribute("src")).toBe(attachmentThumbUrl(asset));
    expect(image.getAttribute("srcset")).toContain("w=1536&f=webp 1536w");
  });

  it("does not request unavailable uploads", () => {
    render(ChatAlbumTile, { view: { ...view, downloadable: false } });

    expect(screen.queryByAltText(view.fileName)).toBeNull();
  });

  it("keeps the full-size viewer source and original dimensions", () => {
    render(ChatAlbumTile, { view });

    expect(gallery.image?.()).toEqual({
      src: attachmentViewerUrl(asset),
      thumbnailSrc: attachmentThumbUrl(asset),
      alt: view.fileName,
      width: 1920,
      height: 1080,
      blurhash: undefined,
    });
  });

  it("settles loading when a responsive image loads", async () => {
    render(ChatAlbumTile, { view });

    const image = screen.getByAltText(view.fileName);

    expect(image.classList.contains("opacity-0")).toBe(true);

    await fireEvent.load(image);

    expect(image.classList.contains("opacity-0")).toBe(false);
  });

  it("shows a failed image without retaining the error for a replacement", async () => {
    const component = render(ChatAlbumTile, { view });

    await fireEvent.error(screen.getByAltText(view.fileName));

    expect(screen.queryByAltText(view.fileName)).toBeNull();

    await component.rerender({ view: { ...view, fileUploadId: "replacementalbum" } });

    expect(screen.getByAltText(view.fileName).getAttribute("srcset")).toContain(
      "/replacementalbum/",
    );
  });
});

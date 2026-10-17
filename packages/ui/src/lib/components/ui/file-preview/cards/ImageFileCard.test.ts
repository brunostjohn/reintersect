import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImageFileCard from "./ImageFileCard.svelte";

const file: FilePreviewFile = {
  id: "screenshot",
  fileName: "screenshot.png",
  mimeType: "image/png",
  size: 590_655,
  width: 1920,
  height: 1080,
  urls: {
    inline: "https://assets.test/image?w=2560&f=webp",
    thumbnail: "https://assets.test/image?w=320&f=webp",
    thumbnailSrcSet:
      "https://assets.test/image?w=320&f=webp 320w, https://assets.test/image?w=1536&f=webp 1536w",
  },
};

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
});

describe("ImageFileCard", () => {
  it("uses responsive thumbnails rather than downloading the original into the card", () => {
    render(ImageFileCard, { file, live: false });

    const image = screen.getByRole("img", { name: file.fileName });

    expect(image.getAttribute("src")).toBe(file.urls.thumbnail);
    expect(image.getAttribute("srcset")).toBe(file.urls.thumbnailSrcSet);
    expect(image.getAttribute("sizes")).toBe("448px");
    expect(image.getAttribute("loading")).toBe("lazy");
  });

  it("keeps direct and local previews without transformed URLs", () => {
    render(ImageFileCard, { file: { ...file, urls: { inline: "blob:preview" } }, live: false });

    const image = screen.getByRole("img", { name: file.fileName });

    expect(image.getAttribute("src")).toBe("blob:preview");
    expect(image.hasAttribute("srcset")).toBe(false);
    expect(image.hasAttribute("sizes")).toBe(false);
  });

  it("does not use auto-size containment when dimensions are unavailable", () => {
    render(ImageFileCard, { file: { ...file, width: undefined, height: undefined }, live: false });

    const image = screen.getByRole("img", { name: file.fileName });

    expect(image.getAttribute("sizes")).toBe("448px");
    expect(image.style.aspectRatio).toBe("");
  });
});

// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { galleryPlaceholder } from "./placeholder.ts";

const createImage = () => {
  const thumbnail = document.createElement("img");
  thumbnail.src = "https://example.com/image.png";
  Object.defineProperties(thumbnail, {
    complete: { value: true },
    naturalWidth: { value: 1600, configurable: true },
    naturalHeight: { value: 1200, configurable: true },
  });
  const element = document.createElement("div");
  element.append(thumbnail);

  return {
    item: {
      key: "image",
      element,
      scope: "images",
      src: thumbnail.src,
      alt: "Image",
      width: 1600,
      height: 1200,
    },
    thumbnail,
  };
};

const mockCanvas = () => {
  const drawImage = vi.fn();
  const createImageData = vi.fn((width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }));
  const putImageData = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
    createImageData,
    putImageData,
  } as unknown as CanvasRenderingContext2D);
  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, "toDataURL")
    .mockReturnValue("data:image/png;base64,first");

  return { drawImage, encode, createImageData, putImageData };
};

afterEach(() => vi.restoreAllMocks());

describe("gallery placeholder cache", () => {
  it("uses the full loaded image even when a blurhash is available", () => {
    const { item, thumbnail } = createImage();
    const { drawImage, encode, putImageData } = mockCanvas();

    expect(galleryPlaceholder({ ...item, blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" })).toBe(
      thumbnail.src,
    );
    expect(drawImage).not.toHaveBeenCalled();
    expect(encode).not.toHaveBeenCalled();
    expect(putImageData).not.toHaveBeenCalled();
  });

  it("decodes blurhashes at the image aspect ratio and invalidates after dimensions change", () => {
    const { item } = createImage();
    item.element.replaceChildren();
    const image = { ...item, blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" };
    const { createImageData, putImageData, encode } = mockCanvas();

    galleryPlaceholder(image);
    galleryPlaceholder(image);
    expect(createImageData).toHaveBeenCalledWith(32, 24);
    expect(putImageData).toHaveBeenCalledOnce();
    expect(encode.mock.contexts[0]).toMatchObject({ width: 32, height: 24 });

    galleryPlaceholder({ ...image, width: 1200, height: 1600 });
    expect(createImageData).toHaveBeenLastCalledWith(24, 32);
    expect(encode.mock.contexts[1]).toMatchObject({ width: 24, height: 32 });
  });

  it("uses the current browser-selected source after it changes", () => {
    const { item, thumbnail } = createImage();

    expect(galleryPlaceholder(item)).toBe(thumbnail.src);
    Object.defineProperty(thumbnail, "currentSrc", { value: "https://example.com/large.png" });
    expect(galleryPlaceholder(item)).toBe("https://example.com/large.png");
  });
});

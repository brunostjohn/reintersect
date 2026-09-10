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
    item: { key: "image", element, src: thumbnail.src, alt: "Image", width: 1600, height: 1200 },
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
  it.each([
    { width: 1600, height: 1200, expectedWidth: 32, expectedHeight: 24 },
    { width: 1200, height: 1600, expectedWidth: 24, expectedHeight: 32 },
  ])(
    "preserves loaded image proportions for $width by $height",
    ({ width, height, expectedWidth, expectedHeight }) => {
      const { item, thumbnail } = createImage();
      Object.defineProperties(thumbnail, {
        naturalWidth: { value: width },
        naturalHeight: { value: height },
      });
      const { drawImage, encode } = mockCanvas();

      galleryPlaceholder(item);
      expect(drawImage).toHaveBeenCalledWith(thumbnail, 0, 0, expectedWidth, expectedHeight);
      expect(encode.mock.contexts[0]).toMatchObject({
        width: expectedWidth,
        height: expectedHeight,
      });
    },
  );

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

  it("reuses a loaded thumbnail without drawing or encoding it again", () => {
    const { item } = createImage();
    const { drawImage, encode } = mockCanvas();

    expect(galleryPlaceholder(item)).toBe("data:image/png;base64,first");
    expect(galleryPlaceholder(item)).toBe("data:image/png;base64,first");
    expect(drawImage).toHaveBeenCalledOnce();
    expect(encode).toHaveBeenCalledOnce();
  });

  it("regenerates a placeholder when the browser-selected image source changes", () => {
    const { item, thumbnail } = createImage();
    const { drawImage, encode } = mockCanvas();

    expect(galleryPlaceholder(item)).toBe("data:image/png;base64,first");
    Object.defineProperty(thumbnail, "currentSrc", { value: "https://example.com/large.png" });
    encode.mockReturnValue("data:image/png;base64,second");

    expect(galleryPlaceholder(item)).toBe("data:image/png;base64,second");
    expect(galleryPlaceholder(item)).toBe("data:image/png;base64,second");
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(encode).toHaveBeenCalledTimes(2);
  });

  it("caches the source fallback when a cross-origin thumbnail cannot be encoded", () => {
    const { item, thumbnail } = createImage();
    const { drawImage, encode } = mockCanvas();
    encode.mockImplementation(() => {
      throw new DOMException("Tainted canvas", "SecurityError");
    });

    expect(galleryPlaceholder(item)).toBe(thumbnail.src);
    expect(galleryPlaceholder(item)).toBe(thumbnail.src);
    expect(drawImage).toHaveBeenCalledOnce();
    expect(encode).toHaveBeenCalledOnce();
  });
});

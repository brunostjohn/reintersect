import type { AttachmentVariantUrlOptions } from "./pictureSources";
import { describe, expect, it } from "vitest";
import { getAssetUrl } from "#svelte/nodes/utils.ts";
import {
  attachmentImageSizes,
  attachmentPageUrl,
  attachmentThumbUrl,
  attachmentVariantUrl,
  attachmentViewerUrl,
  buildAttachmentPictureSources,
  isFileUploadSrc,
  largestVariantUrl,
  PHONE_IMAGE_COLUMN,
} from "./pictureSources";

const FILE_UPLOAD_ID = "cmabc123";

const SIZES = "600px";

const base = getAssetUrl("image", FILE_UPLOAD_ID);

const widthsOf = (srcset: string) =>
  srcset.split(", ").map((entry) => Number(entry.split(" ")[1]?.replace("w", "")));

describe("attachmentVariantUrl", () => {
  it("appends width and format to the original asset URL", () => {
    expect(attachmentVariantUrl({ fileUploadId: FILE_UPLOAD_ID, width: 768, format: "avif" })).toBe(
      `${base}?w=768&f=avif`,
    );
  });

  it("keeps the title segment and composes query params after it", () => {
    const url = attachmentVariantUrl({
      fileUploadId: FILE_UPLOAD_ID,
      title: "holiday photo (1).png",
      width: 320,
      format: "webp",
    });

    expect(url).toBe(`${base}/holiday%20photo%20(1).png?w=320&f=webp`);
    expect(new URL(url).pathname).toBe(
      new URL(`${getAssetUrl("image", `${FILE_UPLOAD_ID}/holiday photo (1).png`)}`).pathname,
    );
  });

  it("encodes query and fragment characters in titles", () => {
    const url = new URL(
      attachmentVariantUrl({
        fileUploadId: FILE_UPLOAD_ID,
        title: "what?#.png",
        width: 320,
        format: "webp",
      }),
    );

    expect(url.pathname.endsWith(`/${FILE_UPLOAD_ID}/what%3F%23.png`)).toBe(true);
    expect(url.searchParams.get("w")).toBe("320");
    expect(url.hash).toBe("");
  });
});

describe("buildAttachmentPictureSources", () => {
  it("uses the full ladder when the source width is unknown", () => {
    const { sources, src, srcset, sizes } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      sizes: SIZES,
    });

    expect(widthsOf(srcset)).toEqual([320, 768, 1536, 2560]);
    expect(sources.map((source) => source.type)).toEqual(["image/avif", "image/webp"]);
    expect(src).toBe(`${base}?w=2560&f=webp`);
    expect(sizes).toBe(SIZES);
  });

  it("trims rungs above the source and appends the source width", () => {
    const { sources, src, srcset } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      width: 1000,
      sizes: SIZES,
    });

    expect(widthsOf(srcset)).toEqual([320, 768, 1000]);
    expect(src).toBe(`${base}?w=1000&f=webp`);
    expect(sources.map((source) => widthsOf(source.srcset))).toEqual([
      [320, 768, 1000],
      [320, 768, 1000],
    ]);
  });

  it("caps the appended rung at the ladder maximum", () => {
    const { srcset } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      width: 4000,
      sizes: SIZES,
    });

    expect(widthsOf(srcset)).toEqual([320, 768, 1536, 2560]);
  });

  it("serves a single source-width rung below the smallest rung", () => {
    const { src, srcset } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      width: 200,
      sizes: SIZES,
    });

    expect(srcset).toBe(`${base}?w=200&f=webp 200w`);
    expect(src).toBe(`${base}?w=200&f=webp`);
  });

  it("omits avif for animated images", () => {
    const { sources, srcset } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      width: 500,
      animated: true,
      sizes: SIZES,
    });

    expect(sources).toEqual([{ type: "image/webp", srcset }]);
  });

  it("composes srcset entries as url and width descriptor pairs", () => {
    const { sources, srcset } = buildAttachmentPictureSources({
      variantUrl: attachmentVariantUrl,
      fileUploadId: FILE_UPLOAD_ID,
      title: "a b.png",
      width: 768,
      sizes: "100vw",
    });

    expect(srcset).toBe(`${base}/a%20b.png?w=320&f=webp 320w, ${base}/a%20b.png?w=768&f=webp 768w`);
    expect(sources[0]).toEqual({
      type: "image/avif",
      srcset: `${base}/a%20b.png?w=320&f=avif 320w, ${base}/a%20b.png?w=768&f=avif 768w`,
    });
  });
});

describe("attachmentImageSizes", () => {
  const TWO_BREAKPOINT_COLUMN = [
    { maxViewport: 639, inset: 66 },
    { maxViewport: 1023, inset: 98 },
  ];

  it("fills the phone column until it reaches the image cap", () => {
    expect(attachmentImageSizes({ column: PHONE_IMAGE_COLUMN, slotWidth: 600 })).toBe(
      "(max-width: 631px) calc(100vw - 32px), 600px",
    );
  });

  it("walks every breakpoint the column stays narrower than the image", () => {
    expect(attachmentImageSizes({ column: TWO_BREAKPOINT_COLUMN, slotWidth: 600 })).toBe(
      "(max-width: 639px) calc(100vw - 66px), (max-width: 697px) calc(100vw - 98px), 600px",
    );
  });

  it("stops at the first breakpoint whose column already fits the image", () => {
    expect(attachmentImageSizes({ column: TWO_BREAKPOINT_COLUMN, slotWidth: 300 })).toBe(
      "(max-width: 365px) calc(100vw - 66px), 300px",
    );
  });

  it("rounds fractional slot widths", () => {
    expect(attachmentImageSizes({ column: [], slotWidth: 533.33 })).toBe("533px");
  });
});

describe("largestVariantUrl", () => {
  it("resolves the top webp rung of the trimmed ladder through the given resolver", () => {
    const variantUrl = ({ fileUploadId, width, format }: AttachmentVariantUrlOptions) =>
      `https://assets.example.test/${fileUploadId}/${width}.${format}`;

    expect(largestVariantUrl({ variantUrl, fileUploadId: FILE_UPLOAD_ID, width: 1000 })).toBe(
      `https://assets.example.test/${FILE_UPLOAD_ID}/1000.webp`,
    );
    expect(largestVariantUrl({ variantUrl, fileUploadId: FILE_UPLOAD_ID })).toBe(
      `https://assets.example.test/${FILE_UPLOAD_ID}/2560.webp`,
    );
  });
});

describe("fixed attachment URLs", () => {
  it("builds the thumbnail and viewer URLs as webp", () => {
    expect(attachmentThumbUrl({ fileUploadId: FILE_UPLOAD_ID })).toBe(`${base}?w=320&f=webp`);
    expect(attachmentViewerUrl({ fileUploadId: FILE_UPLOAD_ID, title: "x.png" })).toBe(
      `${base}/x.png?w=2560&f=webp`,
    );
  });
});

describe("attachmentPageUrl", () => {
  it("adds the page index for later pages", () => {
    expect(
      attachmentPageUrl({
        fileUploadId: FILE_UPLOAD_ID,
        title: "deck.pdf",
        page: 3,
        width: 1536,
        format: "jpeg",
      }),
    ).toBe(`${base}/deck.pdf?w=1536&f=jpeg&p=3`);
  });

  it("keeps the first page on the plain variant URL", () => {
    expect(
      attachmentPageUrl({ fileUploadId: FILE_UPLOAD_ID, page: 0, width: 320, format: "webp" }),
    ).toBe(attachmentThumbUrl({ fileUploadId: FILE_UPLOAD_ID }));
  });
});

describe("isFileUploadSrc", () => {
  it.each([
    ["blob:https://app.reintersect.com/1234", false],
    ["https://example.com/image.png", false],
    ["javascript:alert(1)", false],
    ["data:image/png;base64,AAAA", false],
    [FILE_UPLOAD_ID, true],
    ["", false],
    [undefined, false],
    [null, false],
  ])("classifies %s as %s", (src, expected) => {
    expect(isFileUploadSrc(src)).toBe(expected);
  });
});

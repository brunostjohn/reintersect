import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import type { AttachmentVariantUrlOptions } from "#svelte/nodes/image/pictureSources.ts";
import { describe, expect, it } from "vitest";
import { fileUrls } from "./utils";

const FILE_UPLOAD_ID = "cmfile123";

const ASSETS = "https://assets.example.test";

const media: MediaAdapter = {
  variantUrl: ({ fileUploadId, width, format }: AttachmentVariantUrlOptions) =>
    `${ASSETS}/${fileUploadId}?w=${width}&f=${format}`,
  imageUrl: ({ fileUploadId }) => `${ASSETS}/${fileUploadId}`,
  fileUrl: ({ fileUploadId, title }) => `${ASSETS}/${fileUploadId}/${title}`,
  fileContent: "api",
};

describe("fileUrls", () => {
  it("serves uploaded files through the adapter's inline file URL", () => {
    expect(fileUrls({ id: FILE_UPLOAD_ID, title: "Q3 report.txt", kind: "text", media })).toEqual({
      inline: `${ASSETS}/${FILE_UPLOAD_ID}/Q3 report.txt`,
      thumbnail: undefined,
      thumbnailSrcSet: undefined,
      content: "api",
    });
  });

  it("adds the adapter's ladder thumbnail for uploaded PDFs", () => {
    const urls = fileUrls({ id: FILE_UPLOAD_ID, title: "deck.pdf", kind: "pdf", media });

    expect(urls?.thumbnail).toBe(`${ASSETS}/${FILE_UPLOAD_ID}?w=320&f=webp`);
  });

  it("adds the 320, 768 and 1536 webp rungs as the PDF thumbnail srcset", () => {
    const urls = fileUrls({ id: FILE_UPLOAD_ID, title: "deck.pdf", kind: "pdf", media });
    const rung = (width: number) => `${ASSETS}/${FILE_UPLOAD_ID}?w=${width}&f=webp ${width}w`;

    expect(urls?.thumbnailSrcSet).toBe([rung(320), rung(768), rung(1536)].join(", "));
  });

  it("reads pending data URLs directly", () => {
    const file = "data:application/pdf;base64,JVBERi0=";

    expect(fileUrls({ file, title: "deck.pdf", kind: "pdf", media })).toEqual({
      inline: file,
      content: "direct",
    });
  });

  it("uses transformed image variants for uploaded image file cards", () => {
    const urls = fileUrls({ id: FILE_UPLOAD_ID, title: "screenshot.png", kind: "image", media });
    const rung = (width: number) => `${ASSETS}/${FILE_UPLOAD_ID}?w=${width}&f=webp ${width}w`;

    expect(urls?.inline).toBe(`${ASSETS}/${FILE_UPLOAD_ID}?w=2560&f=webp`);
    expect(urls?.thumbnail).toBe(`${ASSETS}/${FILE_UPLOAD_ID}?w=320&f=webp`);
    expect(urls?.thumbnailSrcSet).toBe([rung(320), rung(768), rung(1536)].join(", "));
  });

  it("returns nothing without an upload id or data URL", () => {
    expect(fileUrls({ title: "deck.pdf", kind: "pdf", media })).toBeUndefined();
  });

  it("returns nothing for an upload when no media adapter resolves it", () => {
    expect(
      fileUrls({ id: FILE_UPLOAD_ID, title: "deck.pdf", kind: "pdf", media: undefined }),
    ).toBeUndefined();
    expect(
      fileUrls({
        id: FILE_UPLOAD_ID,
        title: "deck.pdf",
        kind: "pdf",
        media: { ...media, fileUrl: () => undefined },
      }),
    ).toBeUndefined();
  });
});

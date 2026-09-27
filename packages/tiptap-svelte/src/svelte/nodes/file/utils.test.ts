import { describe, expect, it } from "vitest";
import { attachmentThumbSrcSet, attachmentThumbUrl } from "#svelte/nodes/image/pictureSources.ts";
import { getAssetUrl } from "#svelte/nodes/utils.ts";
import { fileUrls } from "./utils";

const FILE_UPLOAD_ID = "cmfile123";

describe("fileUrls", () => {
  it("serves uploaded files through the inline file route with the title segment", () => {
    expect(fileUrls({ id: FILE_UPLOAD_ID, title: "Q3 report.txt", kind: "text" })).toEqual({
      inline: `${getAssetUrl("file", FILE_UPLOAD_ID)}/Q3%20report.txt`,
      thumbnail: undefined,
      thumbnailSrcSet: undefined,
      content: "api",
    });
  });

  it("adds the ladder thumbnail for uploaded PDFs", () => {
    const urls = fileUrls({ id: FILE_UPLOAD_ID, title: "deck.pdf", kind: "pdf" });

    expect(urls?.thumbnail).toBe(
      attachmentThumbUrl({ fileUploadId: FILE_UPLOAD_ID, title: "deck.pdf" }),
    );
  });

  it("adds the 320, 768 and 1536 webp rungs as the PDF thumbnail srcset", () => {
    const urls = fileUrls({ id: FILE_UPLOAD_ID, title: "deck.pdf", kind: "pdf" });
    const rung = (width: number) =>
      `${getAssetUrl("image", FILE_UPLOAD_ID)}/deck.pdf?w=${width}&f=webp ${width}w`;

    expect(urls?.thumbnailSrcSet).toBe([rung(320), rung(768), rung(1536)].join(", "));
    expect(urls?.thumbnailSrcSet).toBe(
      attachmentThumbSrcSet({ fileUploadId: FILE_UPLOAD_ID, title: "deck.pdf" }),
    );
  });

  it("reads pending data URLs directly", () => {
    const file = "data:application/pdf;base64,JVBERi0=";

    expect(fileUrls({ file, title: "deck.pdf", kind: "pdf" })).toEqual({
      inline: file,
      content: "direct",
    });
  });

  it("returns nothing without an upload id or data URL", () => {
    expect(fileUrls({ title: "deck.pdf", kind: "pdf" })).toBeUndefined();
  });
});

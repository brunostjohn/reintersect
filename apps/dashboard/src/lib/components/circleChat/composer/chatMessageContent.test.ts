import type { KlipyGif } from "$lib/gifs/types";
import { describe, expect, it } from "vitest";
import { isGifContent, uploadOrder } from "$lib/components/circleChat/rowContent";
import { gifMessageContent, hasMessageContent, withUploads } from "./chatMessageContent";
import { fileUploadNode, imageUploadNode } from "./chatUploadNodes";

const GIF_URL = "https://static.klipy.com/ii/935d7ab9d8c6202580a668421940ec81/14/af/um0L4dFH.gif";

const GIF: KlipyGif = {
  id: 8_041_071_659_142_944,
  slug: "hello-hi-662",
  title: "Hello",
  type: "gif",
  file: {
    hd: { gif: { url: GIF_URL, width: 498, height: 498 } },
    sm: { gif: { url: GIF_URL, width: 249, height: 249 } },
  },
};

const BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Screens from the review" }] }],
};

const upload = (id: string) => ({ id, fileName: `${id}.png`, mimeType: "image/png", fileSize: 1 });

describe("withUploads", () => {
  it("puts uploads after the typed message in the order they were attached", () => {
    const content = withUploads(BODY, [
      imageUploadNode(upload("first")),
      fileUploadNode(upload("second"), { pages: null, preview: null }),
    ]);

    expect(content.content[0]).toEqual(BODY.content[0]);
    expect(uploadOrder(content)).toEqual(["first", "second"]);
  });

  it("sends uploads on their own when nothing was typed", () => {
    const content = withUploads({ type: "doc", content: [] }, [imageUploadNode(upload("only"))]);

    expect(content.content).toHaveLength(1);
    expect(hasMessageContent(content)).toBe(true);
  });
});

describe("gifMessageContent", () => {
  it("reads as a GIF message in the stream", () => {
    expect(isGifContent(gifMessageContent(GIF))).toBe(true);
  });

  it("uses the full size GIF with its title", () => {
    expect(gifMessageContent(GIF).content).toEqual([
      { type: "image", attrs: { src: GIF_URL, alt: "Hello" } },
    ]);
  });
});

describe("hasMessageContent", () => {
  it("treats an empty document as nothing to send", () => {
    expect(hasMessageContent({ type: "doc", content: [] })).toBe(false);
    expect(hasMessageContent({ type: "doc" })).toBe(false);
  });
});

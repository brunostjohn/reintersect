import type { MessageAttachmentView } from "$lib/components/agents/model";
import { describe, expect, it } from "vitest";
import {
  albumLayout,
  DOC_EXCERPT_LENGTH,
  directPreviewUrls,
  docExcerpt,
  readingMinutes,
  singleAspect,
  singleWidth,
  videoFrameWidth,
} from "./trayLayout";

const view = (id: string, mimeType: string): MessageAttachmentView => ({
  fileUploadId: id,
  fileName: `${id}.bin`,
  mimeType,
  fileSize: 1024,
  downloadable: true,
});

describe("album layout", () => {
  it.each([
    [1, "single", 1, 0],
    [2, "pair", 2, 0],
    [3, "trio", 3, 0],
    [4, "quad", 4, 0],
    [9, "quad", 4, 5],
  ] as const)("lays out %i tiles as %s", (count, shape, visible, overflow) => {
    expect(albumLayout(count)).toStrictEqual({ shape, visible, overflow });
  });
});

describe("single tile aspect", () => {
  it("keeps the media's own ratio inside portrait and wide bounds", () => {
    expect(singleAspect({ width: 1200, height: 900 })).toBeCloseTo(4 / 3);
    expect(singleAspect({ width: 900, height: 3000 })).toBeCloseTo(3 / 4);
    expect(singleAspect({ width: 4000, height: 1000 })).toBeCloseTo(16 / 9);
  });

  it("falls back to 4:3 when dimensions are unknown", () => {
    expect(singleAspect({ width: undefined, height: undefined })).toBeCloseTo(4 / 3);
    expect(singleAspect({ width: 0, height: 100 })).toBeCloseTo(4 / 3);
  });
});

describe("single width", () => {
  it("fills the column until the photo would pass its height cap", () => {
    expect(singleWidth({ width: 1600, height: 900 })).toBe(`min(100%, calc(20rem * ${16 / 9}))`);
    expect(singleWidth({ width: 900, height: 1600 })).toBe("min(100%, calc(20rem * 0.75))");
  });
});

describe("video frame width", () => {
  it("caps landscape video at the tray width and narrows portrait video to its height cap", () => {
    expect(videoFrameWidth({ width: 1920, height: 1080 })).toBe("min(28rem, 960px)");
    expect(videoFrameWidth({ width: 1080, height: 1920 })).toBe("min(28rem, 304px)");
  });

  it("assumes 16:9 when dimensions are unknown", () => {
    expect(videoFrameWidth({ width: undefined, height: undefined })).toBe("min(28rem, 960px)");
  });
});

describe("direct preview urls", () => {
  it("reads a file straight from its preview url when it has one", () => {
    expect(directPreviewUrls(view("plain", "application/pdf"))).toBeUndefined();
    expect(
      directPreviewUrls({ ...view("local", "application/pdf"), previewUrl: "blob:local" }),
    ).toStrictEqual({ inline: "blob:local", content: "direct" });
  });
});

describe("reading time", () => {
  it("never reads under a minute and rounds longer pastes", () => {
    expect(readingMinutes(200)).toBe(1);
    expect(readingMinutes(6 * 230 * 4)).toBe(4);
  });
});

describe("doc excerpt", () => {
  it("keeps a short paste whole and folds its line breaks", () => {
    expect(docExcerpt("We built it.\n\nSo we stopped.")).toStrictEqual({
      text: "We built it. So we stopped.",
      truncated: false,
    });
  });

  it("cuts a long paste at a word and drops the punctuation before the ellipsis", () => {
    const sentence = "Every decision we made lived in a thread nobody could find a week later. ";
    const excerpt = docExcerpt(sentence.repeat(5));

    expect(excerpt.truncated).toBe(true);
    expect(excerpt.text.length).toBeLessThanOrEqual(DOC_EXCERPT_LENGTH);
    expect(excerpt.text).toMatch(/\w$/u);
  });
});

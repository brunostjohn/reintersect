/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { docItem, fileItem, photoItem, trayView, videoItem } from "./trayFixtures";
import { hasFilePreview, splitTray } from "./traySplit";

jest.mock("@reintersect/tiptap/isomorphic", () => ({ VIDEO_MAX_HEIGHT: 540 }));

const OOXML = "application/vnd.openxmlformats-officedocument";

describe("hasFilePreview", () => {
  it.each([
    ["report.pdf", "application/pdf"],
    ["plan.pages", "application/vnd.apple.pages"],
    ["budget.xlsx", `${OOXML}.spreadsheetml.sheet`],
    ["brief.docx", `${OOXML}.wordprocessingml.document`],
    ["notes.odt", "application/vnd.oasis.opendocument.text"],
    ["deck.pptx", `${OOXML}.presentationml.presentation`],
  ])("previews %s", (fileName, mimeType) => {
    expect(hasFilePreview(trayView({ fileUploadId: fileName, fileName, mimeType }))).toBe(true);
  });

  it.each([
    ["legacy.doc", "application/msword"],
    ["memo.rtf", "application/rtf"],
    ["legacy.ppt", "application/vnd.ms-powerpoint"],
    ["slides.odp", "application/vnd.oasis.opendocument.presentation"],
    ["bundle.zip", "application/zip"],
  ])("keeps %s as a plain file", (fileName, mimeType) => {
    expect(hasFilePreview(trayView({ fileUploadId: fileName, fileName, mimeType }))).toBe(false);
  });

  it("never previews a file that is still uploading", () => {
    const view = trayView({
      fileUploadId: "pending",
      fileName: "report.pdf",
      mimeType: "application/pdf",
      downloadable: false,
    });

    expect(hasFilePreview(view)).toBe(false);
  });
});

describe("splitTray", () => {
  it("sends photos to the album, videos to players and files to tiles", () => {
    const tray = splitTray([
      photoItem("photo-1"),
      videoItem("clip"),
      fileItem({ fileUploadId: "zip", fileName: "bundle.zip", mimeType: "application/zip" }),
      photoItem("photo-2"),
      fileItem({ fileUploadId: "pdf", fileName: "report.pdf", mimeType: "application/pdf" }),
      docItem({ fileUploadId: "doc", fileName: "pasted.txt" }, "Some pasted text"),
    ]);

    expect(tray.images.map((view) => view.fileUploadId)).toEqual(["photo-1", "photo-2"]);
    expect(tray.videos.map((view) => view.fileUploadId)).toEqual(["clip"]);
    expect(tray.tiles.map((tile) => [tile.kind, tile.view.fileUploadId])).toEqual([
      ["doc", "doc"],
      ["preview", "pdf"],
      ["file", "zip"],
    ]);
  });

  it("keeps the document excerpt on its tile", () => {
    const [tile] = splitTray([docItem({ fileUploadId: "doc" }, "Excerpt")]).tiles;

    expect(tile).toMatchObject({ kind: "doc", excerpt: "Excerpt" });
  });

  it("returns nothing for an empty tray", () => {
    expect(splitTray([])).toEqual({ images: [], videos: [], tiles: [] });
  });
});

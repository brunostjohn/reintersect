import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { AttachmentTrayItem } from "$lib/components/circleChat/types";
import { describe, expect, it } from "vitest";
import { hasFilePreview, splitTray } from "./traySplit";

const view = (id: string, mimeType: string): MessageAttachmentView => ({
  fileUploadId: id,
  fileName: `${id}.bin`,
  mimeType,
  fileSize: 1024,
  downloadable: true,
});

const named = (fileName: string, mimeType: string): MessageAttachmentView => ({
  ...view(fileName, mimeType),
  fileName,
});

describe("file previews", () => {
  it("previews documents the file preview can snapshot", () => {
    expect(hasFilePreview(named("launch-plan.pdf", "application/pdf"))).toBe(true);
    expect(
      hasFilePreview(
        named(
          "brief.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
      ),
    ).toBe(true);
    expect(
      hasFilePreview(
        named(
          "deck.pptx",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
      ),
    ).toBe(true);
    expect(
      hasFilePreview(
        named("pricing.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
      ),
    ).toBe(true);
  });

  it("keeps a tile for formats without a snapshot and for unfinished uploads", () => {
    expect(hasFilePreview(named("press-kit.zip", "application/zip"))).toBe(false);
    expect(hasFilePreview(named("legacy.doc", "application/msword"))).toBe(false);
    expect(hasFilePreview(named("old.ppt", "application/vnd.ms-powerpoint"))).toBe(false);
    expect(
      hasFilePreview({ ...named("launch-plan.pdf", "application/pdf"), downloadable: false }),
    ).toBe(false);
  });
});

describe("tray split", () => {
  it("keeps content order inside each kind and plays videos outside the album", () => {
    const items: ReadonlyArray<AttachmentTrayItem> = [
      { kind: "media", view: view("photo-1", "image/png") },
      { kind: "file", view: named("deck.pdf", "application/pdf") },
      { kind: "doc", view: view("paste", "text/plain"), excerpt: "First lines" },
      { kind: "media", view: view("clip", "video/mp4") },
      { kind: "file", view: named("press-kit.zip", "application/zip") },
      { kind: "media", view: view("photo-2", "image/jpeg") },
    ];
    const tray = splitTray(items);
    const ids = (views: ReadonlyArray<MessageAttachmentView>) =>
      views.map(({ fileUploadId }) => fileUploadId);

    expect(ids(tray.images)).toStrictEqual(["photo-1", "photo-2"]);
    expect(ids(tray.videos)).toStrictEqual(["clip"]);
    expect(ids(tray.previews)).toStrictEqual(["deck.pdf"]);
    expect(ids(tray.files)).toStrictEqual(["press-kit.zip"]);
    expect(tray.docs.map(({ view: doc }) => doc.fileUploadId)).toStrictEqual(["paste"]);
  });
});

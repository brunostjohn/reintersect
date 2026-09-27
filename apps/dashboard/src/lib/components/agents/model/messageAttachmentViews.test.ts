import { describe, expect, it } from "vitest";
import {
  attachmentAspectRatio,
  isImageAttachmentView,
  isVideoAttachmentView,
  messageAttachmentViews,
} from "./messageAttachmentViews";

const preview = (fileUploadId: string) => ({
  fileUploadId,
  fileName: `${fileUploadId}.png`,
  mimeType: "image/png",
  fileSize: 128,
  previewUrl: `blob:${fileUploadId}`,
});

describe("messageAttachmentViews", () => {
  it("keeps every pending attachment during partial synchronization", () => {
    const first = preview("first");
    const views = messageAttachmentViews({
      attachments: [
        {
          id: "relation",
          position: 0,
          fileUpload: { ...first, id: "first", objectUrl: "org/conversation/message/first.png" },
        },
      ],
      pending: [first, preview("second"), preview("third")],
    });

    expect(views.map(({ fileUploadId }) => fileUploadId)).toEqual(["first", "second", "third"]);
    expect(views.map(({ previewUrl }) => previewUrl)).toEqual([
      "blob:first",
      "blob:second",
      "blob:third",
    ]);
    expect(views.map(({ downloadable }) => downloadable)).toEqual([true, false, false]);
  });

  it("retains a preview while its synchronized file relation is missing", () => {
    expect(
      messageAttachmentViews({
        attachments: [{ id: "relation", position: 0, fileUpload: null }],
        pending: [preview("first")],
      }),
    ).toEqual([{ ...preview("first"), downloadable: false }]);
  });

  it("does not hand off an optimistic attachment still pointing at its uncopied object", () => {
    const first = preview("first");
    const views = messageAttachmentViews({
      attachments: [
        {
          id: "relation",
          position: 0,
          fileUpload: {
            ...first,
            id: "first",
            objectUrl: "unfinished/org/conversation/message/first.png",
          },
        },
      ],
      pending: [first],
    });

    expect(views).toEqual([{ ...first, downloadable: false }]);
  });

  it("carries synchronized image metadata into the view", () => {
    const [view] = messageAttachmentViews({
      attachments: [
        {
          id: "relation",
          position: 0,
          fileUpload: {
            ...preview("first"),
            id: "first",
            objectUrl: "org/conversation/message/first.png",
            width: 1600,
            height: 900,
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
            imageAnimated: false,
            transformStatus: "Completed",
          },
        },
      ],
      pending: [],
    });

    expect(view).toMatchObject({
      width: 1600,
      height: 900,
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      animated: false,
    });
  });

  it("leaves image metadata undefined until the transform fills it", () => {
    const [view] = messageAttachmentViews({
      attachments: [
        {
          id: "relation",
          position: 0,
          fileUpload: {
            ...preview("first"),
            id: "first",
            objectUrl: "org/conversation/message/first.png",
            width: null,
            height: null,
            blurhash: null,
            imageAnimated: null,
            transformStatus: "Pending",
          },
        },
      ],
      pending: [],
    });

    expect(view?.width).toBeUndefined();
    expect(view?.height).toBeUndefined();
    expect(view?.blurhash).toBeUndefined();
    expect(view?.animated).toBeUndefined();
  });

  it("carries the synchronized page count of a document into the view", () => {
    const attachment = (pageCount: number | null) => ({
      id: "relation",
      position: 0,
      fileUpload: {
        ...preview("first"),
        id: "first",
        fileName: "report.pdf",
        mimeType: "application/pdf",
        objectUrl: "org/conversation/message/report.pdf",
        pageCount,
      },
    });

    const [counted] = messageAttachmentViews({ attachments: [attachment(12)], pending: [] });
    const [unknown] = messageAttachmentViews({ attachments: [attachment(null)], pending: [] });

    expect(counted?.pageCount).toBe(12);
    expect(unknown?.pageCount).toBeUndefined();
  });

  it("carries the rendered page count of a document into the view", () => {
    const attachment = (renderedPageCount: number | undefined) => ({
      id: "relation",
      position: 0,
      fileUpload: {
        ...preview("first"),
        id: "first",
        fileName: "report.pdf",
        mimeType: "application/pdf",
        objectUrl: "org/conversation/message/report.pdf",
        renderedPageCount,
      },
    });

    const [rendered] = messageAttachmentViews({ attachments: [attachment(5)], pending: [] });
    const [unknown] = messageAttachmentViews({ attachments: [attachment(undefined)], pending: [] });

    expect(rendered?.renderedPageCount).toBe(5);
    expect(unknown?.renderedPageCount).toBeUndefined();
  });

  it("honors explicit removal for both synchronized and pending attachments", () => {
    expect(
      messageAttachmentViews({
        attachments: [],
        pending: [preview("first"), preview("second")],
        exclude: new Set(["first"]),
      }).map(({ fileUploadId }) => fileUploadId),
    ).toEqual(["second"]);
  });

  it("classifies video attachments apart from images", () => {
    const views = messageAttachmentViews({
      attachments: [],
      pending: [
        { ...preview("clip"), fileName: "clip.mp4", mimeType: "video/mp4" },
        preview("still"),
      ],
    });

    expect(views.map((view) => [isVideoAttachmentView(view), isImageAttachmentView(view)])).toEqual(
      [
        [true, false],
        [false, true],
      ],
    );
  });

  it("carries synchronized video dimensions and blurhash as an aspect ratio", () => {
    const views = messageAttachmentViews({
      attachments: [
        {
          id: "relation",
          position: 0,
          fileUpload: {
            ...preview("clip"),
            id: "clip",
            fileName: "clip.mp4",
            mimeType: "video/mp4",
            objectUrl: "org/conversation/message/clip.mp4",
            width: 1080,
            height: 1920,
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
          },
        },
      ],
      pending: [],
    });

    expect(views).toMatchObject([
      { fileUploadId: "clip", fileName: "clip.mp4", blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" },
    ]);
    expect(views.map(attachmentAspectRatio)).toEqual(["1080:1920"]);
  });

  it("leaves the aspect ratio undefined until both dimensions are known", () => {
    const views = messageAttachmentViews({
      attachments: [],
      pending: [{ ...preview("clip"), mimeType: "video/mp4" }],
    });

    expect(views.map(attachmentAspectRatio)).toEqual([undefined]);
  });
});

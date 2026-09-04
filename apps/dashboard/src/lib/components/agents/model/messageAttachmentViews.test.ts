import { describe, expect, it } from "vitest";
import { messageAttachmentViews } from "./messageAttachmentViews";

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

  it("honors explicit removal for both synchronized and pending attachments", () => {
    expect(
      messageAttachmentViews({
        attachments: [],
        pending: [preview("first"), preview("second")],
        exclude: new Set(["first"]),
      }).map(({ fileUploadId }) => fileUploadId),
    ).toEqual(["second"]);
  });
});

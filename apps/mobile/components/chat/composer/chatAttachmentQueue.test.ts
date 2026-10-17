/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatAttachmentStatus, ChatComposerAttachment } from "./chatAttachmentQueue";
import {
  acceptAttachments,
  attachmentKindOf,
  attachmentsReady,
  MAX_ATTACHMENT_BYTES,
  MAX_CHAT_ATTACHMENTS,
  uploadsToStart,
} from "./chatAttachmentQueue";

const source = (fileName: string, fileSize = 1024) => ({
  uri: `file:///${fileName}`,
  fileName,
  mimeType: "application/pdf",
  fileSize,
});

const item = (localId: string, status: ChatAttachmentStatus): ChatComposerAttachment => ({
  ...source(localId),
  localId,
  kind: "file",
  status,
});

describe("acceptAttachments", () => {
  it("turns away files over 100 MB and counts them for the toast", () => {
    const result = acceptAttachments({
      incoming: [source("small.pdf"), source("huge.mov", MAX_ATTACHMENT_BYTES + 1)],
      existing: 0,
    });

    expect(result.accepted.map(({ fileName }) => fileName)).toEqual(["small.pdf"]);
    expect(result.tooLarge).toBe(1);
    expect(result.overLimit).toBe(0);
  });

  it("stops at 20 attachments and counts what didn't fit", () => {
    const result = acceptAttachments({
      incoming: [source("a.pdf"), source("b.pdf"), source("c.pdf")],
      existing: MAX_CHAT_ATTACHMENTS - 2,
    });

    expect(result.accepted.map(({ fileName }) => fileName)).toEqual(["a.pdf", "b.pdf"]);
    expect(result.overLimit).toBe(1);
  });
});

describe("uploadsToStart", () => {
  it("starts at most three uploads at once, in order", () => {
    const items = ["one", "two", "three", "four"].map((id) => item(id, "queued"));

    expect(uploadsToStart(items).map(({ localId }) => localId)).toEqual(["one", "two", "three"]);
  });

  it("fills only the free slots while uploads are running", () => {
    const items = [
      item("one", "uploading"),
      item("two", "uploading"),
      item("three", "uploaded"),
      item("four", "queued"),
      item("five", "queued"),
    ];

    expect(uploadsToStart(items).map(({ localId }) => localId)).toEqual(["four"]);
  });

  it("starts nothing while three uploads are running", () => {
    const items = [
      item("one", "uploading"),
      item("two", "uploading"),
      item("three", "uploading"),
      item("four", "queued"),
    ];

    expect(uploadsToStart(items)).toEqual([]);
  });
});

describe("attachmentsReady and attachmentKindOf", () => {
  it("is ready only once every attachment has uploaded", () => {
    expect(attachmentsReady([item("one", "uploaded"), item("two", "failed")])).toBe(false);
    expect(attachmentsReady([item("one", "uploaded")])).toBe(true);
    expect(attachmentsReady([])).toBe(true);
  });

  it("sends photos as images and everything else as files", () => {
    expect(attachmentKindOf("image/heic")).toBe("image");
    expect(attachmentKindOf("video/quicktime")).toBe("file");
    expect(attachmentKindOf("application/pdf")).toBe("file");
  });
});

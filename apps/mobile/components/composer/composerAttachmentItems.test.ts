/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { composerAttachmentItems } from "./composerAttachmentItems";

describe("composerAttachmentItems", () => {
  it("orders trailing attachments, then images, then files", () => {
    const items = composerAttachmentItems({
      trailing: [{ type: "fileAttachment", attrs: { id: "t1" } }],
      images: [{ localId: "i1" }],
      files: [{ localId: "f1" }],
    });

    expect(items.map((item) => item.key)).toEqual(["trailing:t1-0", "image:i1", "file:f1"]);
  });

  it("keys trailing nodes without an id by type and position", () => {
    const items = composerAttachmentItems({
      trailing: [{ type: "fileAttachment" }, { type: "fileAttachment" }],
      images: [],
      files: [],
    });

    expect(items.map((item) => item.key)).toEqual([
      "trailing:fileAttachment-0",
      "trailing:fileAttachment-1",
    ]);
    expect(items.flatMap((item) => (item.kind === "trailing" ? [item.index] : []))).toEqual([0, 1]);
  });

  it("keeps a local id shared by an image and a file distinct", () => {
    const items = composerAttachmentItems({
      trailing: [],
      images: [{ localId: "same" }],
      files: [{ localId: "same" }],
    });

    expect(new Set(items.map((item) => item.key)).size).toBe(2);
  });
});

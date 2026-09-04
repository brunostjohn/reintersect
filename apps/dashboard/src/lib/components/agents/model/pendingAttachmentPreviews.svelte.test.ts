import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingAttachmentPreviews } from "./pendingAttachmentPreviews.svelte";

const messages = Array.from({ length: 20 }, (_, index) => `preview-test-${index}`);
const preview = (fileUploadId: string) => ({
  fileUploadId,
  fileName: "image.png",
  mimeType: "image/png",
  fileSize: 128,
  previewUrl: `blob:${fileUploadId}`,
});

beforeEach(() => {
  vi.stubGlobal(
    "URL",
    class PreviewURL extends URL {
      static revokeObjectURL = vi.fn();
    },
  );
});

afterEach(() => {
  for (const message of messages) pendingAttachmentPreviews.drop(message);
  vi.unstubAllGlobals();
});

describe("pendingAttachmentPreviews", () => {
  it("does not evict an unresolved send when more messages are sent", () => {
    for (const message of messages) pendingAttachmentPreviews.hold(message, [preview(message)]);

    expect(pendingAttachmentPreviews.read("preview-test-0")).toHaveLength(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("does not revoke the retained blob when retry holds the same message", () => {
    const attachment = preview("first");

    pendingAttachmentPreviews.hold("preview-test-0", [attachment]);
    pendingAttachmentPreviews.hold("preview-test-0", [attachment]);

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("only releases the loaded persisted preview and retains its unsynchronized siblings", () => {
    pendingAttachmentPreviews.hold("preview-test-0", [preview("first"), preview("second")]);
    pendingAttachmentPreviews.settle("preview-test-0", "first");

    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:first");
    expect(pendingAttachmentPreviews.read("preview-test-0")).toEqual([preview("second")]);
  });

  it("transfers ownership back to the composer without revoking the blob", () => {
    pendingAttachmentPreviews.hold("preview-test-0", [preview("first")]);

    expect(pendingAttachmentPreviews.reclaim("preview-test-0")).toEqual([preview("first")]);
    expect(pendingAttachmentPreviews.read("preview-test-0")).toEqual([]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});

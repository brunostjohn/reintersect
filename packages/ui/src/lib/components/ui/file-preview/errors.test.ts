import { describe, expect, it } from "vitest";
import {
  FilePreviewDecodeError,
  FilePreviewFetchError,
  FilePreviewLibraryLoadError,
  FilePreviewRenderError,
  FilePreviewTooLargeError,
  FilePreviewWorkerError,
  failureReason,
} from "./errors.ts";

describe("failureReason", () => {
  it.each([
    [new FilePreviewFetchError({ stage: "object", status: 503 }), "fetch"],
    [new FilePreviewDecodeError(), "decode"],
    [new FilePreviewRenderError(), "render"],
    [new FilePreviewLibraryLoadError({ library: "pdfjs-dist" }), "library_load"],
    [new FilePreviewWorkerError(), "worker"],
  ])("maps %s", (error, reason) => {
    expect(failureReason(error)).toBe(reason);
  });

  it("reports a too-large failure as a fetch failure when a caller surfaces one", () => {
    expect(failureReason(new FilePreviewTooLargeError({ size: 1024 }))).toBe("fetch");
  });
});

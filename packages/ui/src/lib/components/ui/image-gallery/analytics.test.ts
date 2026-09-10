import { describe, expect, it, vi } from "vitest";
import { reportImageGalleryOutcome } from "./analytics.ts";

describe("image gallery analytics", () => {
  it("reports the visible outcome without content or image identifiers", () => {
    const capture = vi.fn();

    reportImageGalleryOutcome(capture, {
      event: "image_gallery_opened",
      properties: { image_count: 3, source: "read_only" },
    });

    expect(capture).toHaveBeenCalledExactlyOnceWith({
      event: "image_gallery_opened",
      properties: { image_count: 3, source: "read_only" },
    });
  });

  it("keeps analytics failures outside the viewer action", () => {
    const capture = vi.fn(() => {
      throw new Error("Analytics unavailable");
    });

    expect(() =>
      reportImageGalleryOutcome(capture, {
        event: "image_gallery_failed",
        properties: { reason: "image_load", source: "editor" },
      }),
    ).not.toThrow();
    expect(capture).toHaveBeenCalledOnce();
  });

  it("allows hosts without an analytics adapter", () => {
    expect(() =>
      reportImageGalleryOutcome(undefined, {
        event: "image_gallery_zoomed",
        properties: { source: "read_only" },
      }),
    ).not.toThrow();
  });
});

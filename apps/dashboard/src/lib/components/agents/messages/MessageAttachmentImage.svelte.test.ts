import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MessageAttachmentImage from "./MessageAttachmentImage.svelte";

vi.mock("$lib/effect", () => ({
  agentAttachmentContentUrl: (id: string, state?: "final") =>
    `https://api.test/${id}${state === "final" ? "?final=true" : ""}`,
}));

const view = {
  fileUploadId: "first",
  fileName: "image.png",
  mimeType: "image/png",
  fileSize: 128,
  previewUrl: "blob:first",
  downloadable: true,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

describe("MessageAttachmentImage", () => {
  it("loads a distinct final URL instead of a cached provisional redirect", () => {
    render(MessageAttachmentImage, {
      view: { ...view, previewUrl: undefined },
      onopen: vi.fn(),
      ondownload: vi.fn(),
    });

    expect(screen.getByAltText("image.png").getAttribute("src")).toBe(
      "https://api.test/first?final=true",
    );
  });
  it("does not revoke a preview from a decode that finishes after unmount", async () => {
    const decoded = Promise.withResolvers<void>();
    HTMLImageElement.prototype.decode = () => decoded.promise;
    const onsettled = vi.fn();
    const component = render(MessageAttachmentImage, {
      view,
      onopen: vi.fn(),
      ondownload: vi.fn(),
      onsettled,
    });

    component.unmount();
    decoded.resolve();
    await decoded.promise;
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
  });

  it("ignores a stale decode after optimistic rollback removes downloadability", async () => {
    const decoded = Promise.withResolvers<void>();
    HTMLImageElement.prototype.decode = () => decoded.promise;
    const onsettled = vi.fn();
    const component = render(MessageAttachmentImage, {
      view,
      onopen: vi.fn(),
      ondownload: vi.fn(),
      onsettled,
    });

    await component.rerender({ view: { ...view, downloadable: false } });
    decoded.resolve();
    await decoded.promise;
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:first");
  });

  it("retains its local preview when the final image fails to decode", async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error("unavailable"));
    const onsettled = vi.fn();
    render(MessageAttachmentImage, { view, onopen: vi.fn(), ondownload: vi.fn(), onsettled });

    await Promise.resolve();
    await Promise.resolve();

    expect(onsettled).not.toHaveBeenCalled();
    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:first");
  });

  it("does not carry an image error into a replacement source", async () => {
    const component = render(MessageAttachmentImage, {
      view: { ...view, downloadable: false },
      onopen: vi.fn(),
      ondownload: vi.fn(),
    });
    await fireEvent.error(screen.getByAltText("image.png"));
    await component.rerender({
      view: { ...view, downloadable: false, previewUrl: "blob:replacement" },
    });

    expect(screen.getByAltText("image.png").getAttribute("src")).toBe("blob:replacement");
  });
});

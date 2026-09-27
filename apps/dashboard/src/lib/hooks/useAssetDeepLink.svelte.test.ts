import { ImageGallery } from "@reintersect/ui/image-gallery";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./AssetDeepLinkHarness.test.svelte";

const deepLinkMock = vi.hoisted(() => ({
  page: { url: new URL("https://app.reintersect.com/circles/general/conversation/post-1") },
  toast: { info: vi.fn() },
}));

vi.mock("$app/state", () => ({ page: deepLinkMock.page }));

vi.mock("svelte-sonner", () => ({ toast: deepLinkMock.toast }));

const at = (hash: string) => {
  deepLinkMock.page.url = new URL(
    `https://app.reintersect.com/circles/general/conversation/post-1${hash}`,
  );
};

const pages = (fileId: string) =>
  [0, 1, 2].map((index) => ({
    src: `https://example.com/${fileId}-${index}.png`,
    alt: `Page ${index + 1}`,
    width: 600,
    height: 800,
    document: { fileId, fileName: "report.pdf", kind: "pdf" as const, page: index, pageCount: 3 },
  }));

const scrolledElements = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts;

const fileCard = (fileId: string) => {
  const wrapper = document.createElement("div");
  const file = document.createElement("file");
  file.hidden = true;
  file.setAttribute("data-id", fileId);
  wrapper.append(file);
  return wrapper;
};

const registerCard = (gallery: ImageGallery, fileId: string) => {
  const card = document.createElement("div");
  document.body.append(card);
  gallery.attachDocument(() => pages(fileId))(card);
  flushSync();
  return card;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("useAssetDeepLink", () => {
  it("opens the linked page once the card registers and reports a deep link", () => {
    at("#asset-report-p2");
    const gallery = new ImageGallery("read_only");
    const analytics = vi.fn();
    render(Harness, { gallery, analytics });

    expect(gallery.request).toBeUndefined();

    const card = registerCard(gallery, "report");

    expect(scrolledElements()).toEqual([card]);
    expect(gallery.request?.opener).toBe(card);
    expect(gallery.request?.key.endsWith(":1")).toBe(true);
    expect(analytics).toHaveBeenCalledTimes(1);
    expect(analytics).toHaveBeenCalledWith({
      event: "file_preview_opened",
      properties: { kind: "pdf", source: "read_only", trigger: "deep_link" },
    });

    gallery.close();
    registerCard(gallery, "report");

    expect(gallery.request).toBeUndefined();
    expect(analytics).toHaveBeenCalledTimes(1);
  });

  it("scrolls to a file card already on the page without waiting for the deadline", async () => {
    vi.useFakeTimers();
    at("#reply-reply1-asset-notes");
    const wrapper = fileCard("notes");
    document.body.append(wrapper);
    render(Harness, { gallery: new ImageGallery("read_only"), analytics: vi.fn() });

    expect(scrolledElements()).toEqual([wrapper]);

    await vi.advanceTimersByTimeAsync(8000);

    expect(scrolledElements()).toEqual([wrapper]);
    expect(deepLinkMock.toast.info).not.toHaveBeenCalled();
  });

  it("scrolls to a file card as soon as its reply row mounts", async () => {
    vi.useFakeTimers();
    at("#reply-reply1-asset-sheet");
    render(Harness, { gallery: new ImageGallery("read_only"), analytics: vi.fn() });

    expect(scrolledElements()).toEqual([]);

    const wrapper = fileCard("sheet");
    document.body.append(wrapper);
    await vi.advanceTimersByTimeAsync(0);

    expect(scrolledElements()).toEqual([wrapper]);

    await vi.advanceTimersByTimeAsync(8000);

    expect(scrolledElements()).toEqual([wrapper]);
    expect(deepLinkMock.toast.info).not.toHaveBeenCalled();
  });

  it("tells the reader when the linked file never appears", async () => {
    vi.useFakeTimers();
    at("#asset-missing");
    const analytics = vi.fn();
    render(Harness, { gallery: new ImageGallery("read_only"), analytics });

    await vi.advanceTimersByTimeAsync(8000);

    expect(deepLinkMock.toast.info).toHaveBeenCalledWith(
      "Couldn't find the linked file in this conversation.",
    );
    expect(analytics).not.toHaveBeenCalled();
  });
});

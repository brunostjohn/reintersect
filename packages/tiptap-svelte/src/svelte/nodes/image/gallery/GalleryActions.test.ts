// @vitest-environment jsdom

import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import GalleryActionsHarness from "./GalleryActionsHarness.test.svelte";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({
  toast: { error: toastError },
}));

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Button: (await import("./ButtonStub.test.svelte")).default,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  toastError.mockReset();
});

const createMedia = () => {
  const download = vi.fn(async () => ({
    url: "https://files.example.com/original.png",
    fileName: "photo.png",
    mimeType: "image/png",
  }));
  const downloadImage = vi.fn(async (_fileId: string) => ({
    url: "https://files.example.com/photo.jpg",
    fileName: "photo.jpg",
    mimeType: "image/jpeg",
  }));
  const media: MediaAdapter = {
    variantUrl: ({ fileUploadId, width }) => `https://assets.example.test/${fileUploadId}/${width}`,
    imageUrl: ({ fileUploadId }) => `https://assets.example.test/${fileUploadId}`,
    fileUrl: ({ fileUploadId }) => `https://assets.example.test/${fileUploadId}/file`,
    fileContent: "direct",
    downloads: {
      file: { mutationFn: download },
      image: { mutationFn: downloadImage },
    },
  };

  return { media, download, downloadImage };
};

const image = {
  key: "photo",
  element: document.createElement("div"),
  src: "https://files.example.com/photo.webp",
  alt: "Photo",
  width: 1600,
  height: 1200,
  scope: "images",
};

const documentPage = {
  key: "report",
  element: document.createElement("div"),
  src: "",
  alt: "Page 1 of report.pdf",
  width: 612,
  height: 792,
  scope: "report",
  document: {
    fileId: "uploadreport",
    fileName: "report.pdf",
    kind: "pdf" as const,
    page: 0,
    pageCount: 2,
    openUrl: "https://api.example.com/asset/file/uploadreport/report.pdf",
  },
};

describe("GalleryActions", () => {
  it("offers one Save image button that saves the jpeg rendition", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { media, download, downloadImage } = createMedia();
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { media, image: { ...image, fileId: "uploadgallery" } },
      }),
    );
    flushSync();

    const buttons = document.querySelectorAll("button");

    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute("aria-label")).toBe("Save image");

    buttons[0]?.click();

    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(downloadImage).toHaveBeenCalledWith("uploadgallery", expect.anything());
    expect(download).not.toHaveBeenCalled();
    expect(click.mock.contexts[0]).toMatchObject({
      href: "https://files.example.com/photo.jpg",
      download: "photo.jpg",
    });
  });

  it("links to the original for an image without a file upload", () => {
    const { media } = createMedia();
    mounted.push(mount(GalleryActionsHarness, { target: document.body, props: { media, image } }));
    flushSync();

    expect(document.querySelector("[aria-label='Save image']")).toBeNull();
    expect(document.querySelector("[aria-label='Open original']")).not.toBeNull();
  });

  it("downloads the original document and offers it in a new tab", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { media, download, downloadImage } = createMedia();
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { media, image: documentPage },
      }),
    );
    flushSync();

    expect(document.querySelector("[aria-label='Open in new tab']")).not.toBeNull();
    expect(document.querySelector("[aria-label='Open original']")).toBeNull();

    document.querySelector<HTMLButtonElement>("[aria-label='Download file']")?.click();

    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(download).toHaveBeenCalledWith("uploadreport", expect.anything());
    expect(downloadImage).not.toHaveBeenCalled();
  });

  it("offers no save or download without the media adapter's download capability", () => {
    const { media } = createMedia();
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { media: { ...media, downloads: undefined }, image: documentPage },
      }),
    );
    flushSync();

    expect(document.querySelector("[aria-label='Download file']")).toBeNull();
    expect(document.querySelector("[aria-label='Open in new tab']")).not.toBeNull();
  });

  it("reports a failed document download as a file preview failure", async () => {
    const analytics = vi.fn();
    const { media, download } = createMedia();
    download.mockRejectedValueOnce(new Error("offline"));
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { media, image: documentPage, analytics },
      }),
    );
    flushSync();

    document.querySelector<HTMLButtonElement>("[aria-label='Download file']")?.click();

    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Could not download file. Try again."),
    );
    expect(analytics).toHaveBeenCalledWith({
      event: "file_preview_failed",
      properties: { kind: "pdf", source: "read_only", reason: "download" },
    });
  });
});

// @vitest-environment jsdom

import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
import { Either } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import GalleryActionsHarness from "./GalleryActionsHarness.test.svelte";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({
  toast: { error: toastError },
}));

vi.mock("@reintersect/ui", async () => ({
  Button: (await import("./ButtonStub.test.svelte")).default,
}));

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
  toastError.mockReset();
});

const createUploadProvider = () => {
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
  const uploadProvider: UploadProviderContext = {
    uploadMutationOptions: { mutationFn: async () => ({ id: "upload" }) },
    downloadMutationOptions: { mutationFn: download },
    downloadImageMutationOptions: { mutationFn: downloadImage },
    copyLinkMutationOptions: {
      mutationFn: async () => ({ shareUrl: "", fileName: "", mimeType: "" }),
    },
    videoUpload: {
      create: async () =>
        Either.right({ fileUploadId: "video", uploadId: "upload", uploadUrl: "" }),
      complete: async () => Either.right({ status: "Preparing" }),
      onFailed: () => {},
    },
  };

  return { uploadProvider, download, downloadImage };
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
    const { uploadProvider, download, downloadImage } = createUploadProvider();
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { uploadProvider, image: { ...image, fileId: "uploadgallery" } },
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
    const { uploadProvider } = createUploadProvider();
    mounted.push(
      mount(GalleryActionsHarness, { target: document.body, props: { uploadProvider, image } }),
    );
    flushSync();

    expect(document.querySelector("[aria-label='Save image']")).toBeNull();
    expect(document.querySelector("[aria-label='Open original']")).not.toBeNull();
  });

  it("downloads the original document and offers it in a new tab", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { uploadProvider, download, downloadImage } = createUploadProvider();
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { uploadProvider, image: documentPage },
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

  it("reports a failed document download as a file preview failure", async () => {
    const analytics = vi.fn();
    const { uploadProvider, download } = createUploadProvider();
    download.mockRejectedValueOnce(new Error("offline"));
    mounted.push(
      mount(GalleryActionsHarness, {
        target: document.body,
        props: { uploadProvider, image: documentPage, analytics },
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

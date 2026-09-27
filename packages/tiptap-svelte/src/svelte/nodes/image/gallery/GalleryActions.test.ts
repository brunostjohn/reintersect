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
});

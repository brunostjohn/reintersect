// @vitest-environment jsdom

import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
import { MutationObserver } from "@tanstack/query-core";
import { Either } from "effect";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImagePlaceholderNodeViewHarness from "./ImagePlaceholderNodeViewHarness.test.svelte";

const { blurhashImageFile } = vi.hoisted(() => ({ blurhashImageFile: vi.fn() }));
const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("#svelte/nodes/image/utils.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#svelte/nodes/image/utils.ts")>()),
  blurhashImageFile,
}));

vi.mock("svelte-sonner", () => ({
  toast: { error: toastError },
}));

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));

vi.mock("./ActionButton.svelte", async () => ({
  default: (await import("./ActionButtonStub.test.svelte")).default,
}));

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

const deferred = <T>(): Deferred<T> => {
  const state = { resolve: (_value: T) => {} };
  const promise = new Promise<T>((resolve) => {
    state.resolve = resolve;
  });
  return { promise, resolve: state.resolve };
};

type UploadMutationFn = NonNullable<UploadProviderContext["uploadMutationOptions"]["mutationFn"]>;

const createUploadProvider = (mutationFn: UploadMutationFn): UploadProviderContext => ({
  uploadMutationOptions: { mutationFn },
  downloadMutationOptions: {
    mutationFn: async () => ({
      url: "https://example.com/image",
      fileName: "image.png",
      mimeType: "image/png",
    }),
  },
  downloadImageMutationOptions: {
    mutationFn: async () => ({
      url: "https://example.com/image.jpg",
      fileName: "image.jpg",
      mimeType: "image/jpeg",
    }),
  },
  copyLinkMutationOptions: {
    mutationFn: async () => ({
      shareUrl: "https://example.com/image",
      fileName: "image.png",
      mimeType: "image/png",
    }),
  },
  videoUpload: {
    create: async () => Either.right({ fileUploadId: "video", uploadId: "upload", uploadUrl: "" }),
    complete: async () => Either.right({ status: "Preparing" }),
    onFailed: () => {},
  },
});

const PLACEHOLDER_ID = "placeholder-1";

const mounted: Array<ReturnType<typeof mount>> = [];

const createEditor = (uploadProvider: UploadProviderContext) => {
  const component = mount(ImagePlaceholderNodeViewHarness, {
    target: document.body,
    props: { uploadProvider, placeholderId: PLACEHOLDER_ID },
  });
  mounted.push(component);
  flushSync();
  const editor = component.getEditor();
  if (!editor) throw new Error("Editor not created");
  return editor;
};

const getStatus = () => document.querySelector('[role="status"]')?.textContent;

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

beforeEach(() => {
  blurhashImageFile.mockReset();
  toastError.mockReset();
});

describe("ImagePlaceholderNodeView upload lifecycle", () => {
  it("waits for image metadata before uploading and preserves it on replacement", async () => {
    const blur = deferred<{ hash: string; width: number; height: number }>();
    const upload = deferred<{ id: string }>();
    blurhashImageFile.mockReturnValue(blur.promise);
    const uploadFile = vi.fn<UploadMutationFn>(() => upload.promise);
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(getStatus()).toBe("Preparing image..."));
    expect(uploadFile).not.toHaveBeenCalled();

    blur.resolve({ hash: "LKO2?U%2Tw=w]~RBVZRi};RPxuwH", width: 1920, height: 1080 });
    await vi.waitFor(() => expect(getStatus()).toBe("Uploading..."));
    expect(uploadFile).toHaveBeenCalledOnce();

    upload.resolve({ id: "uploaded-image" });
    await vi.waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe("image"));
    expect(editor.can().undo()).toBe(false);

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "image",
      attrs: {
        id: "uploaded-image",
        blurhash: "LKO2?U%2Tw=w]~RBVZRi};RPxuwH",
        width: 1920,
        height: 1080,
      },
    });
  });

  it("does not upload when the placeholder is deleted during preparation", async () => {
    const mutate = vi.spyOn(MutationObserver.prototype, "mutate");
    const blur = deferred<{ hash: string; width: number; height: number }>();
    blurhashImageFile.mockReturnValue(blur.promise);
    const uploadFile = vi.fn<UploadMutationFn>(async () => ({ id: "should-not-upload" }));
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(getStatus()).toBe("Preparing image..."));
    expect(mutate).toHaveBeenCalledOnce();
    const completion = mutate.mock.results[0]?.value;
    expect(editor.commands.deleteImagePlaceholder(PLACEHOLDER_ID)).toBe(true);
    await Promise.resolve();
    flushSync();

    blur.resolve({ hash: "hash", width: 800, height: 600 });
    await expect(completion).rejects.toMatchObject({ name: "AbortError" });
    flushSync();

    expect(uploadFile).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
  });

  it("uploads when blurhash preprocessing has no result", async () => {
    const upload = deferred<{ id: string }>();
    blurhashImageFile.mockResolvedValue(undefined);
    const uploadFile = vi.fn<UploadMutationFn>(() => upload.promise);
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(getStatus()).toBe("Uploading..."));
    expect(uploadFile).toHaveBeenCalledOnce();

    upload.resolve({ id: "uploaded-image" });
    await vi.waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe("image"));

    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: "image",
      attrs: {
        id: "uploaded-image",
        blurhash: null,
        width: 120,
        height: 120,
      },
    });
  });

  it("does not start a retry upload after deletion during preparation", async () => {
    const mutate = vi.spyOn(MutationObserver.prototype, "mutate");
    const blur = deferred<{ hash: string; width: number; height: number }>();
    blurhashImageFile.mockResolvedValueOnce(undefined).mockReturnValueOnce(blur.promise);
    const uploadFile = vi
      .fn<UploadMutationFn>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: "should-not-upload" });
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(document.body.textContent).toContain("Upload failed"));
    expect(toastError).toHaveBeenCalledOnce();
    toastError.mockClear();
    document.querySelector<HTMLButtonElement>('[aria-label="Retry upload"]')?.click();
    await vi.waitFor(() => expect(blurhashImageFile).toHaveBeenCalledTimes(2));
    const completion = mutate.mock.results[1]?.value;
    expect(editor.commands.deleteImagePlaceholder(PLACEHOLDER_ID)).toBe(true);
    await Promise.resolve();
    flushSync();

    blur.resolve({ hash: "hash", width: 800, height: 600 });
    await expect(completion).rejects.toMatchObject({ name: "AbortError" });
    flushSync();

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
    expect(uploadFile.mock.calls[0]?.[0].abortSignal?.aborted).toBe(true);
    expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
  });

  it("reuses successful metadata when retrying an upload", async () => {
    blurhashImageFile
      .mockResolvedValueOnce({ hash: "original-hash", width: 1920, height: 1080 })
      .mockResolvedValueOnce(undefined);
    const uploadFile = vi
      .fn<UploadMutationFn>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: "uploaded-image" });
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(document.body.textContent).toContain("Upload failed"));
    document.querySelector<HTMLButtonElement>('[aria-label="Retry upload"]')?.click();
    await vi.waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe("image"));

    expect(blurhashImageFile).toHaveBeenCalledOnce();
    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(editor.getJSON().content?.[0]?.attrs).toMatchObject({
      blurhash: "original-hash",
      width: 1920,
      height: 1080,
    });
  });

  it("aborts an in-flight retry when the placeholder is deleted", async () => {
    const upload = deferred<{ id: string }>();
    blurhashImageFile.mockResolvedValue({ hash: "hash", width: 800, height: 600 });
    const uploadFile = vi
      .fn<UploadMutationFn>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockReturnValueOnce(upload.promise);
    const editor = createEditor(createUploadProvider(uploadFile));

    await vi.waitFor(() => expect(document.body.textContent).toContain("Upload failed"));
    document.querySelector<HTMLButtonElement>('[aria-label="Retry upload"]')?.click();
    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
    const signal = uploadFile.mock.calls[1]?.[0].abortSignal;
    expect(signal?.aborted).toBe(false);

    editor.commands.deleteImagePlaceholder(PLACEHOLDER_ID);
    await Promise.resolve();
    flushSync();

    expect(signal?.aborted).toBe(true);
    upload.resolve({ id: "deleted-image" });
    await upload.promise;
    flushSync();
    expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
  });
});

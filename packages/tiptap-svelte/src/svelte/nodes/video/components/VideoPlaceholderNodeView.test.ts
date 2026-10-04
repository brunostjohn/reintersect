// @vitest-environment jsdom

import type {
  UploadProviderContext,
  VideoUploadProvider,
} from "#svelte/nodes/file/uploadProviderContext.ts";
import { Video } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Either } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileHandler } from "#svelte/nodes/file/fileHandler.ts";
import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
import { VideoUploadSession } from "#svelte/nodes/video/upload/videoUploadSession.svelte.ts";
import { VideoPlaceholder } from "#svelte/nodes/video/videoPlaceholderNode.ts";

type Listener = (event: CustomEvent) => void;

const { uploads, FakeUpload } = vi.hoisted(() => {
  class HoistedUpload {
    readonly listeners = new Map<string, Listener[]>();
    readonly pause = vi.fn();
    readonly resume = vi.fn();
    readonly abort = vi.fn();

    on(name: string, listener: Listener) {
      this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
    }

    emit(name: string, detail?: unknown) {
      this.listeners.get(name)?.forEach((listener) => {
        listener(new CustomEvent(name, { detail }));
      });
    }
  }

  return { uploads: [] as HoistedUpload[], FakeUpload: HoistedUpload };
});

vi.mock("@mux/upchunk", () => ({
  createUpload: () => {
    const upload = new FakeUpload();
    uploads.push(upload);
    return upload;
  },
}));

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Button: (await import("#svelte/nodes/image/gallery/ButtonStub.test.svelte")).default,
    Shimmer: (await import("#svelte/nodes/externalReference/Primitive.test.svelte")).default,
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/Shimmer", async () => ({ default: (await uiStubs()).Shimmer }));

const PLACEHOLDER_ID = "placeholder-1";
const PLACEHOLDER_ATTRS = {
  id: PLACEHOLDER_ID,
  title: "demo.mp4",
  type: "video/mp4",
  size: 5,
  durationMs: 1200,
  aspectRatio: "16:9",
  previewUrl: "",
};

const editors: Editor[] = [];

const createProvider = () => ({
  create: vi.fn<VideoUploadProvider["create"]>(() =>
    Promise.resolve(
      Either.right({
        fileUploadId: "upload-1",
        uploadId: "mux-1",
        uploadUrl: "https://storage.test/1",
      }),
    ),
  ),
  complete: vi.fn<VideoUploadProvider["complete"]>(() =>
    Promise.resolve(Either.right({ status: "Preparing" })),
  ),
  onFailed: vi.fn<VideoUploadProvider["onFailed"]>(),
});

const uploadProviderFor = (videoUpload: VideoUploadProvider): UploadProviderContext => ({
  uploadMutationOptions: {},
  videoUpload,
});

interface CreateEditorOptions {
  videoUpload: VideoUploadProvider;
  file: File | null;
  fileHandler?: typeof FileHandler;
}

const createEditor = ({ videoUpload, file, fileHandler = FileHandler }: CreateEditorOptions) => {
  const element = document.createElement("div");
  document.body.append(element);

  const editor = new Editor({
    element,
    extensions: [
      StarterKit,
      Video().baseNodeCreate(),
      VideoPlaceholder.configure({
        contexts: new Map([[UPLOAD_PROVIDER_CONTEXT_KEY, uploadProviderFor(videoUpload)]]),
      }),
      fileHandler,
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
  editors.push(editor);

  if (file) editor.storage.fileHandler.pendingFiles.set(PLACEHOLDER_ID, file);
  editor.commands.setVideoPlaceholder(PLACEHOLDER_ATTRS);
  return editor;
};

const videoFile = () => new File(["video"], "demo.mp4", { type: "video/mp4" });

const firstNodeType = (editor: Editor) => editor.getJSON().content?.[0]?.type;

const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const buttonByText = (text: string) =>
  Array.from(document.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === text,
  );

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
  uploads.splice(0);
  document.body.replaceChildren();
});

describe("VideoPlaceholderNodeView", () => {
  it("creates, stores and starts an upload session on mount", async () => {
    const provider = createProvider();
    const editor = createEditor({ videoUpload: provider, file: videoFile() });

    await vi.waitFor(() => expect(uploads).toHaveLength(1));

    const session = editor.storage.fileHandler.videoSessions.get(PLACEHOLDER_ID);
    expect(session).toBeInstanceOf(VideoUploadSession);
    expect(provider.create).toHaveBeenCalledOnce();
    expect(provider.create.mock.calls[0]?.[0]).toEqual({
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 5,
    });

    uploads[0]?.emit("progress", 42);
    await vi.waitFor(() => expect(document.body.textContent).toContain("42%"));
    expect(document.querySelector('[role="progressbar"]')?.getAttribute("aria-valuenow")).toBe(
      "42",
    );
  });

  it("reports a failed upload with the surface its editor was configured for", async () => {
    const provider = createProvider();
    const editor = createEditor({
      videoUpload: provider,
      file: videoFile(),
      fileHandler: FileHandler.configure({ surface: "comments" }),
    });

    await vi.waitFor(() => expect(uploads).toHaveLength(1));
    uploads[0]?.emit("error", { response: { statusCode: 503 } });

    const session = editor.storage.fileHandler.videoSessions.get(PLACEHOLDER_ID);
    expect(session?.failure).toEqual({
      failureCategory: "network",
      retryable: true,
      sizeBucket: "lt_100mb",
      surface: "comments",
    });
    expect(provider.onFailed).toHaveBeenCalledWith(session?.failure);
  });

  it("replaces the placeholder with the video node when the upload is done", async () => {
    const provider = createProvider();
    const editor = createEditor({ videoUpload: provider, file: videoFile() });

    await vi.waitFor(() => expect(uploads).toHaveLength(1));
    uploads[0]?.emit("success");

    await vi.waitFor(() => expect(firstNodeType(editor)).toBe("video"));
    expect(provider.complete).toHaveBeenCalledWith("upload-1", expect.any(AbortSignal));
    expect(editor.getJSON().content?.[0]?.attrs).toEqual({
      id: "upload-1",
      title: "demo.mp4",
      type: "video/mp4",
      size: 5,
      durationMs: 1200,
      aspectRatio: "16:9",
    });
    expect(editor.storage.fileHandler.pendingFiles.size).toBe(0);
    expect(editor.storage.fileHandler.videoSessions.size).toBe(0);
  });

  it("deletes the placeholder when the upload is cancelled", async () => {
    const provider = createProvider();
    const editor = createEditor({ videoUpload: provider, file: videoFile() });

    await vi.waitFor(() => expect(button("Cancel upload")).not.toBeNull());
    await vi.waitFor(() => expect(uploads).toHaveLength(1));
    button("Cancel upload")?.click();

    await vi.waitFor(() => expect(firstNodeType(editor)).toBe("paragraph"));
    expect(uploads[0]?.abort).toHaveBeenCalledOnce();
    expect(editor.getJSON().content?.some(({ type }) => type === "videoPlaceholder")).toBe(false);
    expect(editor.storage.fileHandler.pendingFiles.size).toBe(0);
    expect(editor.storage.fileHandler.videoSessions.size).toBe(0);
  });

  it("shows a cancelled upload with only Remove when the pending file is gone", async () => {
    const provider = createProvider();
    const editor = createEditor({ videoUpload: provider, file: null });

    await vi.waitFor(() => expect(document.body.textContent).toContain("Upload cancelled"));
    expect(provider.create).not.toHaveBeenCalled();
    expect(buttonByText("Retry")).toBeUndefined();

    buttonByText("Remove")?.click();
    await vi.waitFor(() => expect(firstNodeType(editor)).toBe("paragraph"));
  });
});

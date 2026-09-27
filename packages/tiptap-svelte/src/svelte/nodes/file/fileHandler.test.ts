// @vitest-environment jsdom

import type { FileError } from "#svelte/nodes/image/utils.ts";
import type { VideoUploadSession } from "#svelte/nodes/video/index.ts";
import { MAX_VIDEO_UPLOAD_BYTES, VideoPlaceholder } from "@reintersect/tiptap/isomorphic";
import { Editor } from "@tiptap/core";
import { Slice } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FileHandler, hasActiveVideoUploads } from "./fileHandler";

const PLACEHOLDER_ATTRS = {
  id: "placeholder-1",
  title: "demo.mp4",
  type: "video/mp4",
  size: 5,
  durationMs: null,
  aspectRatio: null,
  previewUrl: "",
};

const editors: Editor[] = [];

const createDropEvent = (files: File[]) => {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    clientX: { value: 0 },
    clientY: { value: 0 },
    dataTransfer: {
      value: {
        files,
      },
    },
  });
  return event as DragEvent;
};

interface CreateEditorOptions {
  onDrop: (editor: Editor, files: File[], pos: number) => void;
  onValidationError?: (errors: FileError[]) => void;
}

const createEditor = ({ onDrop, onValidationError }: CreateEditorOptions) => {
  const editor = new Editor({
    extensions: [
      StarterKit,
      VideoPlaceholder,
      FileHandler.configure({ allowedMimeTypes: [], onDrop, onValidationError }),
    ],
    content: "<p>Text</p>",
  });
  editors.push(editor);

  const handleDrop = (event: DragEvent, moved: boolean) =>
    editor.view.someProp("handleDrop", (handler) =>
      handler(editor.view, event, Slice.empty, moved),
    ) ?? false;

  return { editor, handleDrop };
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    editor.destroy();
  });
});

describe("file drop handling", () => {
  it("leaves internal node moves to ProseMirror", () => {
    const onDrop = vi.fn();
    const { handleDrop } = createEditor({ onDrop });
    const event = createDropEvent([new File(["image"], "image.png", { type: "image/png" })]);

    const handled = handleDrop(event, true);

    expect(handled).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("continues to upload files dropped from outside the editor", () => {
    const onDrop = vi.fn();
    const { editor, handleDrop } = createEditor({ onDrop });
    const file = new File(["image"], "image.png", { type: "image/png" });
    const event = createDropEvent([file]);
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ inside: -1, pos: 0 });

    const handled = handleDrop(event, false);

    expect(handled).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(onDrop).toHaveBeenCalledWith(editor, [file], 0);
  });
});

const sizedFile = (name: string, type: string, size: number) => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });

  return file;
};

describe("file size limits", () => {
  it("accepts videos up to 2 GB while other files keep the default limit", () => {
    const onDrop = vi.fn();
    const onValidationError = vi.fn();
    const { editor, handleDrop } = createEditor({ onDrop, onValidationError });
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue({ inside: -1, pos: 0 });
    const video = sizedFile("demo.mp4", "video/mp4", MAX_VIDEO_UPLOAD_BYTES);
    const oversizedVideo = sizedFile("long.mp4", "video/mp4", MAX_VIDEO_UPLOAD_BYTES + 1);
    const document = sizedFile("scan.pdf", "application/pdf", 200 * 1024 * 1024);

    handleDrop(createDropEvent([video, oversizedVideo, document]), false);

    expect(onDrop).toHaveBeenCalledWith(editor, [video], 0);
    expect(onValidationError).toHaveBeenCalledWith([
      { file: oversizedVideo, reason: "size" },
      { file: document, reason: "size" },
    ]);
  });
});

const fakeSession = (active: boolean) => {
  const session = { active, cancel: vi.fn(), abort: vi.fn() };

  return { session, upload: session as unknown as VideoUploadSession };
};

describe("video upload sessions", () => {
  it("cancels the session whose placeholder leaves the document", () => {
    const { editor } = createEditor({ onDrop: vi.fn() });
    const { session, upload } = fakeSession(true);
    editor.commands.setVideoPlaceholder(PLACEHOLDER_ATTRS);
    editor.storage.fileHandler.videoSessions.set(PLACEHOLDER_ATTRS.id, upload);

    editor.commands.insertContent("more");
    expect(session.cancel).not.toHaveBeenCalled();

    editor.commands.deleteVideoPlaceholder(PLACEHOLDER_ATTRS.id);

    expect(session.cancel).toHaveBeenCalledOnce();
    expect(editor.storage.fileHandler.videoSessions.has(PLACEHOLDER_ATTRS.id)).toBe(false);
  });

  it("guards page unload only while an upload is active", () => {
    const { editor } = createEditor({ onDrop: vi.fn() });
    const { videoSessions } = editor.storage.fileHandler;
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);

      return event.defaultPrevented;
    };

    videoSessions.set("finished", fakeSession(false).upload);
    expect(unload()).toBe(false);

    videoSessions.set("uploading", fakeSession(true).upload);
    expect(unload()).toBe(true);

    videoSessions.delete("uploading");
    expect(unload()).toBe(false);
  });

  it("reports active uploads across every editor until they finish or the editor is destroyed", () => {
    const first = createEditor({ onDrop: vi.fn() }).editor;
    const second = createEditor({ onDrop: vi.fn() }).editor;
    const uploading = fakeSession(true);
    expect(hasActiveVideoUploads()).toBe(false);

    first.storage.fileHandler.videoSessions.set("finished", fakeSession(false).upload);
    expect(hasActiveVideoUploads()).toBe(false);

    second.storage.fileHandler.videoSessions.set("uploading", uploading.upload);
    expect(hasActiveVideoUploads()).toBe(true);

    uploading.session.active = false;
    expect(hasActiveVideoUploads()).toBe(false);

    uploading.session.active = true;
    second.destroy();
    expect(hasActiveVideoUploads()).toBe(false);
  });
});

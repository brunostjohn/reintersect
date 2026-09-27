import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { VideoUploadSurface } from "#svelte/nodes/file/uploadProviderContext.ts";
import type { VideoUploadSession } from "#svelte/nodes/video/index.ts";
import { MAX_VIDEO_UPLOAD_BYTES } from "@reintersect/tiptap/isomorphic";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { BROWSER } from "esm-env";
import { type FileError, type FileValidationOptions, filterFiles } from "../image/utils";

type FileHandlePluginOptions = {
  key?: PluginKey;
  editor: Editor;
  onPaste?: (editor: Editor, files: File[], pasteContent?: string) => void;
  onDrop?: (editor: Editor, files: File[], pos: number) => void;
  onValidationError?: (errors: FileError[]) => void;
} & FileValidationOptions;

type FileHandlerOptions = Omit<FileHandlePluginOptions, "key" | "editor"> & {
  surface: VideoUploadSurface;
};

type AttachFileOptions = {
  multiple?: boolean;
};

const DEFAULT_MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

export interface FileHandlerStorage {
  /**
   * Holds the in-memory File for each pending upload, keyed by the placeholder
   * node's id. The ProseMirror document never carries the file bytes — only the
   * id — so large files don't blow up editor state. Entries are removed by
   * placeholder NodeViews on success / destroy.
   */
  pendingFiles: Map<string, File>;
  videoSessions: Map<string, VideoUploadSession>;
  surface: VideoUploadSurface;
}

const sessionMapsWithUploads = new Set<VideoSessionMap>();

export const hasActiveVideoUploads = () =>
  Array.from(sessionMapsWithUploads).some((sessions) => sessions.hasActiveUpload);

class VideoSessionMap extends Map<string, VideoUploadSession> {
  get hasActiveUpload() {
    return Array.from(this.values()).some((session) => session.active);
  }

  #guardUnload = (event: BeforeUnloadEvent) => {
    if (!this.hasActiveUpload) return;

    event.preventDefault();
    event.returnValue = "";
  };

  override set(placeholderId: string, session: VideoUploadSession) {
    super.set(placeholderId, session);
    this.#syncUnloadGuard();
    return this;
  }

  override delete(placeholderId: string) {
    const deleted = super.delete(placeholderId);
    this.#syncUnloadGuard();
    return deleted;
  }

  override clear() {
    super.clear();
    this.#syncUnloadGuard();
  }

  #syncUnloadGuard() {
    if (this.size > 0) sessionMapsWithUploads.add(this);
    else sessionMapsWithUploads.delete(this);

    if (!BROWSER) return;

    if (this.size > 0) window.addEventListener("beforeunload", this.#guardUnload);
    else window.removeEventListener("beforeunload", this.#guardUnload);
  }
}

const videoPlaceholderIds = (doc: ProseMirrorNode) => {
  const ids = new Set<string>();

  doc.descendants((node) => {
    if (node.type.name === "videoPlaceholder") ids.add(node.attrs.id);
    return !node.isAtom;
  });

  return ids;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    fileHandler: {
      attachFile: (options?: AttachFileOptions) => ReturnType;
    };
  }
  interface Storage {
    fileHandler: FileHandlerStorage;
  }
}

const FileHandlePlugin = (options: FileHandlePluginOptions) => {
  const {
    key,
    editor,
    onPaste,
    onDrop,
    onValidationError,
    allowedMimeTypes,
    maxFileSize,
    maxFileSizeByMimeGroup,
  } = options;

  return new Plugin({
    key: key || new PluginKey("fileHandler"),

    props: {
      handleDrop(view, event, _slice, moved) {
        const { dataTransfer } = event;

        // Some browsers expose the contents of an internally dragged image as
        // a File. Let ProseMirror handle node moves instead of treating that
        // File as a new upload.
        if (moved) {
          return false;
        }

        if (!dataTransfer?.files.length) {
          return false;
        }

        event.preventDefault();

        const pos = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });

        const [validFiles, errors] = filterFiles(Array.from(dataTransfer.files), {
          allowedMimeTypes,
          maxFileSize,
          maxFileSizeByMimeGroup,
          allowBase64: false,
        });

        if (errors.length > 0 && onValidationError) {
          onValidationError(errors);
        }

        if (validFiles.length > 0 && onDrop) {
          onDrop(editor, validFiles, pos?.pos ?? 0);
          return true;
        }
        return false;
      },

      handlePaste(_, event) {
        const { clipboardData } = event;

        if (!clipboardData?.files.length) {
          return false;
        }

        const [validFiles, errors] = filterFiles(Array.from(clipboardData.files), {
          allowedMimeTypes,
          maxFileSize,
          maxFileSizeByMimeGroup,
          allowBase64: false,
        });
        const html = clipboardData.getData("text/html");

        if (errors.length > 0 && onValidationError) {
          onValidationError(errors);
        }

        if (validFiles.length > 0 && onPaste) {
          event.preventDefault();
          onPaste(editor, validFiles, html);
          return true;
        }

        return false;
      },
    },
  });
};

export const FileHandler = Extension.create<FileHandlerOptions, FileHandlerStorage>({
  name: "fileHandler",

  addOptions() {
    return {
      allowedMimeTypes: [],
      maxFileSize: DEFAULT_MAX_FILE_SIZE,
      maxFileSizeByMimeGroup: { "video/*": MAX_VIDEO_UPLOAD_BYTES },
      surface: "unknown",
    };
  },

  addStorage() {
    return {
      pendingFiles: new Map<string, File>(),
      videoSessions: new VideoSessionMap(),
      surface: this.options.surface,
    };
  },

  onTransaction({ transaction }) {
    const { videoSessions } = this.storage;
    if (videoSessions.size === 0 || !transaction.docChanged) return;

    const remaining = videoPlaceholderIds(transaction.doc);
    const vanished = Array.from(videoSessions).filter(([id]) => !remaining.has(id));

    vanished.forEach(([id, session]) => {
      videoSessions.delete(id);
      session.cancel();
    });
  },

  onDestroy() {
    const { videoSessions } = this.storage;

    videoSessions.forEach((session) => {
      session.abort();
    });
    videoSessions.clear();
  },

  addCommands() {
    return {
      attachFile:
        (_options?: AttachFileOptions) =>
        ({ editor }) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = this.options.allowedMimeTypes.join(",");
          input.multiple = _options?.multiple ?? true;
          input.onchange = () => {
            const { files } = input;
            if (!files) return;

            const [validFiles, errors] = filterFiles(Array.from(files), {
              allowedMimeTypes: this.options.allowedMimeTypes,
              maxFileSize: this.options.maxFileSize,
              maxFileSizeByMimeGroup: this.options.maxFileSizeByMimeGroup,
              allowBase64: false,
            });

            if (errors.length > 0 && this.options.onValidationError) {
              this.options.onValidationError(errors);
            }

            if (validFiles.length > 0 && this.options.onDrop) {
              const pos = editor.state.selection.from;
              this.options.onDrop(editor, validFiles, pos);
            }

            return false;
          };

          input.click();
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      FileHandlePlugin({
        key: new PluginKey(this.name),
        editor: this.editor,
        ...this.options,
      }),
    ];
  },
});

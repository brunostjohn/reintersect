import type { MutationOptions } from "@tanstack/query-core";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { type FileError, type FileValidationOptions, filterFiles } from "../image/utils";

type FileHandlePluginOptions = {
  key?: PluginKey;
  editor: Editor;
  onPaste?: (editor: Editor, files: File[], pasteContent?: string) => void;
  onDrop?: (editor: Editor, files: File[], pos: number) => void;
  onValidationError?: (errors: FileError[]) => void;
  uploadMutationOptions?: UploadMutationOptions;
  downloadMutationOptions?: DownloadMutationOptions;
} & FileValidationOptions;

export type UploadMutationOptions = MutationOptions<
  { id: string },
  Error,
  { file: File; abortSignal?: AbortSignal },
  unknown
>;

export type DownloadMutationOptions = MutationOptions<
  { url: string; fileName: string; mimeType: string },
  Error,
  string,
  unknown
>;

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
}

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
  const { key, editor, onPaste, onDrop, onValidationError, allowedMimeTypes, maxFileSize } =
    options;

  return new Plugin({
    key: key || new PluginKey("fileHandler"),

    props: {
      handleDrop(view, event) {
        const { dataTransfer } = event;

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

export const FileHandler = Extension.create<
  Omit<FileHandlePluginOptions, "key" | "editor">,
  FileHandlerStorage
>({
  name: "fileHandler",

  addOptions() {
    return {
      allowedMimeTypes: [],
      maxFileSize: DEFAULT_MAX_FILE_SIZE,
    };
  },

  addStorage() {
    return {
      pendingFiles: new Map<string, File>(),
    };
  },

  addCommands() {
    return {
      attachFile:
        (_options?: AttachFileOptions) =>
        ({ editor }) => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = this.options.allowedMimeTypes.join(",");
          input.multiple = _options?.multiple ?? false;
          input.onchange = () => {
            const { files } = input;
            if (!files) return;

            const [validFiles, errors] = filterFiles(Array.from(files), {
              allowedMimeTypes: this.options.allowedMimeTypes,
              maxFileSize: this.options.maxFileSize,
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

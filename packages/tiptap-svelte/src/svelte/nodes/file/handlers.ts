import type { Editor, JSONContent, Range } from "@tiptap/core";
import type { FileError } from "#svelte/nodes/image/utils.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { probeVideoFile } from "@reintersect/ui/video-player";
import { NodeSelection } from "@tiptap/pm/state";
import { Option } from "effect";
import { DEV } from "esm-env";
import { toast } from "svelte-sonner";
import { scrollSelectionAfterLayout } from "#svelte/editorState/scrollCaretIntoView.ts";
import { selectAfterBlock } from "#svelte/editorState/selectAfterBlock.ts";
import { invariant } from "#svelte/utils.ts";

export const HandleFileInsertion = (editor: Editor, files: File[], pos: number) => {
  files.forEach((file) => {
    void processFile(editor, file, pos);
  });
};

export const HandleFilePaste = (editor: Editor, files: File[]) => {
  files.forEach((file) => {
    void processFile(editor, file);
  });
};

const FILE_ERROR_DESCRIPTIONS = {
  size: m.common_feedback_file_too_large,
  type: m.common_feedback_file_type_unsupported,
  invalidBase64: m.common_feedback_file_unreadable,
  base64NotAllowed: m.common_feedback_file_unreadable,
} satisfies Record<FileError["reason"], () => string>;

export const HandleFileValidationErrors = (errors: FileError[]) => {
  errors.forEach(({ file, reason }) => {
    const oversizedVideo =
      reason === "size" && file instanceof File && file.type.startsWith("video/");

    toast.error(m.editor_files_validation_error(), {
      position: "bottom-right",
      description: oversizedVideo ? m.video_upload_too_large() : FILE_ERROR_DESCRIPTIONS[reason](),
    });
  });
};

// "image/png" -> "image/*"
const mimeGroup = (file: File) =>
  Option.map(
    Option.liftPredicate(file.type, (type) => type.includes("/")),
    (type) => `${type.split("/")[0]}/*`,
  );

interface InsertPlaceholderOptions {
  editor: Editor;
  insertPosition: number | Range;
  placeholder: JSONContent;
}

const insertPlaceholder = ({ editor, insertPosition, placeholder }: InsertPlaceholderOptions) => {
  editor
    .chain()
    .insertContentAt(insertPosition, placeholder)
    .command(({ tr }) => {
      const { selection } = tr;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== placeholder.type) {
        return true;
      }

      selectAfterBlock(tr, selection.to);
      return true;
    })
    .run();
  scrollSelectionAfterLayout(editor);
};

const processFile = async (editor: Editor, file: File, pos?: number) => {
  try {
    const insertPosition = pos ?? editor.state.selection;
    const { from, to } =
      typeof insertPosition === "number"
        ? { from: insertPosition, to: insertPosition }
        : insertPosition;

    invariant(
      from >= 0 && to <= editor.state.doc.content.size,
      "Insert position must be within the document bounds.",
    );

    if (file.type in handlers) {
      await handlers[file.type](editor, file, insertPosition);
      return;
    }

    const group = mimeGroup(file);
    if (Option.isSome(group) && group.value in handlers) {
      await handlers[group.value](editor, file, insertPosition);
      return;
    }

    await handleGenericFile(editor, file, insertPosition);
  } catch (err) {
    if (err instanceof Error) {
      toast.error(m.editor_file_processing_error(), {
        position: "bottom-right",
        description: DEV
          ? err.message
          : m.editor_file_processing_error_description({ fileName: file.name }),
      });
    }
  }
};

const handleImageFile = (editor: Editor, file: File, insertPosition: number | Range) => {
  const placeholderId = createId();
  const previewUrl = URL.createObjectURL(file);

  // Hand the File to the FileHandler storage so the placeholder NodeView can
  // pick it up by id without round-tripping the bytes through ProseMirror state.
  editor.storage.fileHandler.pendingFiles.set(placeholderId, file);

  insertPlaceholder({
    editor,
    insertPosition,
    placeholder: {
      type: "imagePlaceholder",
      attrs: {
        id: placeholderId,
        title: file.name,
        type: file.type,
        size: file.size,
        previewUrl,
      },
    },
  });
};

const handleGenericFile = (editor: Editor, file: File, insertPosition: number | Range) => {
  const placeholderId = createId();
  editor.storage.fileHandler.pendingFiles.set(placeholderId, file);

  insertPlaceholder({
    editor,
    insertPosition,
    placeholder: {
      type: "filePlaceholder",
      attrs: {
        id: placeholderId,
        title: file.name,
        type: file.type,
        size: file.size,
      },
    },
  });
};

const handleVideoFile = async (editor: Editor, file: File, insertPosition: number | Range) => {
  const placeholderId = createId();
  editor.storage.fileHandler.pendingFiles.set(placeholderId, file);

  const { durationMs, aspectRatio, posterBlob } = await probeVideoFile(file);
  if (editor.isDestroyed) {
    editor.storage.fileHandler.pendingFiles.delete(placeholderId);
    return;
  }

  const documentEnd = editor.state.doc.content.size;
  const clampedPosition =
    typeof insertPosition === "number"
      ? Math.min(insertPosition, documentEnd)
      : {
          from: Math.min(insertPosition.from, documentEnd),
          to: Math.min(insertPosition.to, documentEnd),
        };

  insertPlaceholder({
    editor,
    insertPosition: clampedPosition,
    placeholder: {
      type: "videoPlaceholder",
      attrs: {
        id: placeholderId,
        title: file.name,
        type: file.type,
        size: file.size,
        durationMs,
        aspectRatio,
        previewUrl: posterBlob ? URL.createObjectURL(posterBlob) : "",
      },
    },
  });
};

const handlers: Record<
  string,
  (editor: Editor, file: File, insertPosition: number | Range) => Promise<void> | void
> = {
  "image/*": handleImageFile,
  "video/*": handleVideoFile,
} as const;

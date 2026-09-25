import type { Editor, JSONContent, Range } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { NodeSelection } from "@tiptap/pm/state";
import { DEV } from "esm-env";
import { toast } from "svelte-sonner";
import { scrollSelectionAfterLayout } from "#svelte/editor/scrollCaretIntoView.ts";
import { selectAfterBlock } from "#svelte/editor/selectAfterBlock.ts";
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

// "image/png" -> "image/*"
const extractMimeGroup = (file: File): string => {
  const parts = file.type.split("/");
  invariant(parts.length > 1, `Expected MIME type to have a group and subtype: ${file.type}`);
  return `${parts[0]}/*`;
};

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

    const mimeGroup = extractMimeGroup(file);
    if (mimeGroup in handlers) {
      await handlers[mimeGroup](editor, file, insertPosition);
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

const handlers: Record<
  string,
  (editor: Editor, file: File, insertPosition: number | Range) => Promise<void> | void
> = {
  "image/*": handleImageFile,
} as const;

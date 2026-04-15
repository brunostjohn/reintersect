import type { Editor } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { DEV } from "esm-env";
import { toast } from "svelte-sonner";
import { blurhashImageFile } from "$lib/components/tiptap/image/utils";
import { invariant } from "$lib/components/tiptap/utils";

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

const processFile = async (editor: Editor, file: File, pos?: number) => {
  try {
    const insertPosition = pos ?? editor.state.doc.content.size;

    invariant(
      insertPosition >= 0 && insertPosition <= editor.state.doc.content.size,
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
      toast.error("File processing error", {
        position: "bottom-right",
        description: DEV
          ? err.message
          : `An error occurred while processing the file: ${file.name}.`,
      });
    }
  }
};

const handleImageFile = async (editor: Editor, file: File, insertPosition: number) => {
  const placeholderId = createId();
  const previewUrl = URL.createObjectURL(file);

  // Hand the File to the FileHandler storage so the placeholder NodeView can
  // pick it up by id without round-tripping the bytes through ProseMirror state.
  editor.storage.fileHandler.pendingFiles.set(placeholderId, file);

  let blur: Awaited<ReturnType<typeof blurhashImageFile>>;
  try {
    blur = await blurhashImageFile(file);
  } catch {
    blur = undefined;
  }

  editor.commands.insertContentAt(insertPosition, {
    type: "imagePlaceholder",
    attrs: {
      id: placeholderId,
      title: file.name,
      type: file.type,
      size: file.size,
      previewUrl,
      blurhash: blur?.hash ?? null,
      width: blur?.width ?? null,
      height: blur?.height ?? null,
    },
  });
};

const handleGenericFile = (editor: Editor, file: File, insertPosition: number) => {
  const placeholderId = createId();
  editor.storage.fileHandler.pendingFiles.set(placeholderId, file);

  editor.commands.insertContentAt(insertPosition, {
    type: "filePlaceholder",
    attrs: {
      id: placeholderId,
      title: file.name,
      type: file.type,
      size: file.size,
    },
  });
};

const handlers: Record<
  string,
  (editor: Editor, file: File, insertPosition: number) => Promise<void> | void
> = {
  "image/*": handleImageFile,
} as const;

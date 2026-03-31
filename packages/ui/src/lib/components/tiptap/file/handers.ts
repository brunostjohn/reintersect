import type { Editor } from "@tiptap/core";
import { DEV } from "esm-env";
import { toast } from "svelte-sonner";
import { fileToBase64 } from "$lib/components/tiptap/image/utils";
import { invariant } from "$lib/components/tiptap/utils";

export const HandleFileInsertion = (editor: Editor, files: File[], pos: number) => {
  files.forEach((file) => {
    processFile(editor, file, pos);
  });
};

export const HandleFilePaste = (editor: Editor, files: File[]) => {
  files.forEach((file) => {
    processFile(editor, file);
  });
};

// "image/png" -> "image"
const extractMimeGroup = (file: File): string => {
  const parts = file.type.split("/");
  invariant(parts.length > 1, `Expected MIME type to have a group and subtype: ${file.type}`);
  return `${parts[0]}/*`;
};

const processFile = (editor: Editor, file: File, pos?: number) => {
  try {
    // Handle Specific MIME Types
    if (file.type in handlers) {
      const handler = handlers[file.type];
      handler(editor, file, pos);
      return;
    }

    // Handle MIME Groups
    const mimeGroup = extractMimeGroup(file);
    if (mimeGroup in handlers) {
      const handler = handlers[`${mimeGroup}`];
      handler(editor, file, pos);
      return;
    }

    void handleGenericFile(editor, file, pos);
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

const handleImageFile = async (editor: Editor, file: File, pos?: number) => {
  const src = await fileToBase64(file);

  const insertPosition = pos ?? editor.state.doc.content.size;

  invariant(
    insertPosition >= 0 && insertPosition <= editor.state.doc.content.size,
    "Insert position must be within the document bounds.",
  );

  editor.commands.insertContentAt(insertPosition, {
    type: "image",
    attrs: { src },
  });
};

const handleGenericFile = async (editor: Editor, file: File, pos?: number) => {
  const src = await fileToBase64(file);

  const insertPosition = pos ?? editor.state.doc.content.size - 1;

  invariant(
    insertPosition >= 0 && insertPosition <= editor.state.doc.content.size,
    "Insert position must be within the document bounds.",
  );

  editor.commands.insertContentAt(insertPosition, {
    type: "file",
    attrs: { file: src, title: file.name },
  });
};

const handlers: Record<string, (editor: Editor, file: File, pos?: number) => void> = {
  "image/*": handleImageFile,
};

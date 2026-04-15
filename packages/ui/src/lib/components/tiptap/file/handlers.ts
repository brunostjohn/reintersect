import type { Editor } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { DEV } from "esm-env";
import { toast } from "svelte-sonner";
import { blurhashImageFile } from "$lib/components/tiptap/image/utils";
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
    const insertPosition = pos ?? editor.state.doc.content.size;

    invariant(
      insertPosition >= 0 && insertPosition <= editor.state.doc.content.size,
      "Insert position must be within the document bounds.",
    );

    // Handle Specific MIME Types
    if (file.type in handlers) {
      const handler = handlers[file.type];
      handler(editor, file, insertPosition);
      return;
    }

    // Handle MIME Groups
    const mimeGroup = extractMimeGroup(file);
    if (mimeGroup in handlers) {
      const handler = handlers[`${mimeGroup}`];
      handler(editor, file, insertPosition);
      return;
    }

    void handleGenericFile(editor, file, insertPosition);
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
  const { fileName, fileType, fileData } = await fileToAttrs(file);
  const placeholderId = createId();

  const blurhashResult = await blurhashImageFile(file);

  editor.commands.insertContentAt(insertPosition, {
    type: "imagePlaceholder",
    attrs: {
      id: placeholderId,
      title: fileName,
      type: fileType,
      data: fileData,
      blurhash: blurhashResult?.hash ?? null,
      width: blurhashResult?.width ?? null,
      height: blurhashResult?.height ?? null,
    },
  });
};

const handleGenericFile = async (editor: Editor, file: File, insertPosition: number) => {
  // Force base64
  // editor.commands.insertContentAt(insertPosition, {
  //   type: "file",
  //   attrs: { title: file.name, file: await fileToBase64(file) },
  // });
  // return;

  const { fileName, fileType, fileData } = await fileToAttrs(file);

  editor.commands.insertContentAt(insertPosition, {
    type: "filePlaceholder",
    attrs: {
      id: createId(),
      title: fileName,
      type: fileType,
      data: fileData,
    },
  });
};

const handlers: Record<string, (editor: Editor, file: File, insertPosition: number) => void> = {
  "image/*": handleImageFile,
} as const;

async function fileToAttrs(file: File) {
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  return {
    fileName: file.name,
    fileType: file.type,
    fileData: data,
  };
}

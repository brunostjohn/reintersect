import { StarterKit } from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { toast } from "svelte-sonner";
import { Image } from "../image";
import { FileHandler, File as FileNode } from "../file";
import { HandleFileInsertion, HandleFilePaste } from "../file/handers";
import type { TiptapProps } from "../Tiptap.svelte";
import { createLowlight, all } from "lowlight";
import { Emoji } from "@tiptap/extension-emoji";
import { emojiSuggestion } from "../emoji";
import { EditorIdExtension } from "../editorIdExtension";
import type { Contexts } from "../context";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
  contexts: Contexts;
};

const lowlight = createLowlight(all);

export const getMessagesExtensions = (config: ExtensionConfig) => {
  const { placeholder = "Press '/' for commands...", editorId = "", contexts } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    Placeholder.configure({
      placeholder: () => placeholder,
    }),
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3],
        HTMLAttributes: {
          class: "tiptap-heading",
        },
      },
      codeBlock: false,
    }),
    CodeBlockLowlight.configure({
      lowlight,
      defaultLanguage: "typescript",
    }),
    Typography.configure({}),
    FileNode.configure({ contexts }),
    Image.configure({ contexts }),
    FileHandler.configure({
      allowBase64: true,
      allowedMimeTypes: [], // allow all mime types
      maxFileSize: 5 * 1024 * 1024,
      onDrop: HandleFileInsertion,
      onPaste: HandleFilePaste,
      onValidationError: (errors) => {
        errors.forEach((error) => {
          toast.error("file validation error", {
            position: "bottom-right",
            description: error.reason,
          });
        });
      },
    }),
    Emoji.configure({ suggestion: emojiSuggestion }),
  ];
};

import type { Contexts } from "../context";
import type { TiptapProps } from "../Tiptap.svelte";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { all, createLowlight } from "lowlight";
import { toast } from "svelte-sonner";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import { EditorIdExtension } from "../editorIdExtension";
import { emojiSuggestion } from "../emoji";
import { FileHandler, File as FileNode } from "../file";
import { HandleFileInsertion, HandleFilePaste } from "../file/handers";
import { ignoreCmdEnter } from "../ignoreCmdEnter";
import { Image } from "../image";
import { SlashCommandExtension } from "../slashMenu";
import { appendIf } from "../utils";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
  contexts: Contexts;
};

const lowlight = createLowlight(all);

export const getPostsExtensions = (config: ExtensionConfig) => {
  const {
    editable = true,
    placeholder = "Start typing or press '/' for commands...",
    bubbleMenuContainer = undefined,
    editorId = "",
    contexts,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    SlashCommandExtension,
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
    ignoreCmdEnter,
    ...appendIf(
      editable,
      GlobalDragHandle.configure({
        dragHandleWidth: 20,
      }),
    ),
  ];
};

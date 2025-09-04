import { appendIf } from "../utils";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import BubbleMenuExt from "@tiptap/extension-bubble-menu";
import Typography from "@tiptap/extension-typography";
import Underline from "@tiptap/extension-underline";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { toast } from "svelte-sonner";
import Link from "../link";
import { Image } from "../image";
import { FileHandler, File as FileNode } from "../file";
import { HandleFileInsertion, HandleFilePaste } from "../file/handers";
import type { TiptapProps } from "../Tiptap.svelte";
import { createLowlight, all } from "lowlight";
import Emoji from "@tiptap/extension-emoji";
import { emojiSuggestion } from "../emoji";
import { EditorIdExtension } from "../editorIdExtension";
import { SlashCommandExtension } from "../slashMenu";
import { ignoreCmdEnter } from "../ignoreCmdEnter";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
};

export const getPostsExtensions = (config: ExtensionConfig) => {
  const {
    editable = true,
    placeholder = "Press '/' for commands...",
    bubbleMenuContainer = undefined,
    editorId = "",
  } = config;

  const lowlight = createLowlight(all);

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
    }),
    Typography.configure({}),
    Underline.configure({}),
    Link,
    FileNode,
    Image,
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
    ...appendIf(
      !!bubbleMenuContainer,
      BubbleMenuExt.configure({
        element: bubbleMenuContainer,
      })
    ),
    ignoreCmdEnter,
    ...appendIf(
      editable,
      GlobalDragHandle.configure({
        dragHandleWidth: 20,
      })
    ),
  ];
};

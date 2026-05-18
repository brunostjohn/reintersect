import type { Extensions } from "@tiptap/core";
import type { Contexts } from "@/lib/svelte";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { all, createLowlight } from "lowlight";
import { toast } from "svelte-sonner";
import {
  EditorIdExtension,
  EditorNavExtension,
  ignoreCmdEnter,
  PasteCleanupGoogleDocs,
  PasteCleanupGranola,
  PasteCleanupWord,
  shiftEnter,
} from "@/isomorphic";
import {
  collapseSelectionOnEscape,
  ignoreEnter,
  linkWithKeyboardShortcut,
} from "@/svelte/editor/editorExtensions";
import { emojiSuggestion } from "@/svelte/editor/suggestions/emoji";
import {
  FileHandler,
  File as FileNode,
  FilePlaceholder,
  HandleFileInsertion,
  HandleFilePaste,
} from "@/svelte/nodes/file";
import { Image, ImagePlaceholder } from "@/svelte/nodes/image";

export interface MessagesPresetConfig {
  placeholder?: string;
  editorId?: string;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  ignoreCmdEnter?: boolean;
  ignoreEnter?: boolean;
  shiftEnterIsNewLine?: boolean;
  contexts: Contexts;
}

const lowlight = createLowlight(all);

export const getMessagesPreset = (config: MessagesPresetConfig): Extensions => {
  const {
    placeholder = "Start typing or press '/' for commands...",
    editorId = "",
    onEscapeStart,
    onEscapeEnd,
    ignoreCmdEnter: shouldIgnoreCmdEnter = false,
    ignoreEnter: shouldIgnoreEnter = false,
    shiftEnterIsNewLine = false,
    contexts,
  } = config;

  const uploadProvider = contexts.get("uploadProvider");
  const { uploadMutationOptions, downloadMutationOptions } = uploadProvider ?? {};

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
      link: false,
      codeBlock: false,
    }),
    linkWithKeyboardShortcut.configure({
      enableClickSelection: true,
      openOnClick: false,
    }),
    CodeBlockLowlight.configure({
      lowlight,
      defaultLanguage: "typescript",
    }),
    Typography.configure({}),
    FileNode.configure({ contexts }),
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    FileHandler.configure({
      allowedMimeTypes: [],
      uploadMutationOptions,
      downloadMutationOptions,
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
    PasteCleanupGoogleDocs,
    PasteCleanupGranola,
    PasteCleanupWord,
    collapseSelectionOnEscape,
    ...(shouldIgnoreCmdEnter ? [ignoreCmdEnter] : []),
    ...(shouldIgnoreEnter ? [ignoreEnter] : []),
    ...(shiftEnterIsNewLine ? [shiftEnter] : []),
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

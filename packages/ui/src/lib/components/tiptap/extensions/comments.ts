import type { Contexts } from "$lib/components/tiptap/context";
import type { TiptapProps } from "$lib/components/tiptap/Tiptap.svelte";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { all, createLowlight } from "lowlight";
import { toast } from "svelte-sonner";
import { EditorIdExtension } from "$lib/components/tiptap/editorIdExtension";
import { emojiSuggestion } from "$lib/components/tiptap/emoji";
import { FileHandler, File as FileNode, FilePlaceholder } from "$lib/components/tiptap/file";
import { HandleFileInsertion, HandleFilePaste } from "$lib/components/tiptap/file/handlers";
import { ignoreCmdEnter } from "$lib/components/tiptap/ignoreCmdEnter";
import { Image, ImagePlaceholder } from "$lib/components/tiptap/image";
import { PasteCleanupGoogleDocs } from "$lib/components/tiptap/pasteCleanupGoogleDocs";
import { PasteCleanupGranola } from "$lib/components/tiptap/pasteCleanupGranola";
import { PasteCleanupWord } from "$lib/components/tiptap/pasteCleanupWord";
import { SlashCommandExtension } from "$lib/components/tiptap/slashMenu";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
  contexts: Contexts;
};

const lowlight = createLowlight(all);

export const getCommentsExtensions = (config: ExtensionConfig) => {
  const {
    editable = true,
    placeholder = "Start typing or press '/' for commands...",
    bubbleMenuContainer = undefined,
    editorId = "",
    contexts,
  } = config;

  const uploadProvider = contexts.get("uploadProvider");
  const { uploadMutationOptions, downloadMutationOptions } = uploadProvider ?? {};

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
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    FileHandler.configure({
      allowBase64: true,
      allowedMimeTypes: [], // allow all mime types
      maxFileSize: 100 * 1024 * 1024, // 100MB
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
    ignoreCmdEnter,
  ];
};

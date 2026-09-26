import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { m } from "@reintersect/copy/messages";
import { EditorIdExtension, PasteCleanup } from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import { toast } from "svelte-sonner";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { PasteExternalReferenceLinks } from "#svelte/editor/editorExtensions/pasteExternalReferenceLinks.ts";
import { PasteImageLinks } from "#svelte/editor/editorExtensions/pasteImageLinks.ts";
import { PasteMarkdown } from "#svelte/editor/editorExtensions/pasteMarkdown.ts";
import { SlashCommandExtension } from "#svelte/editor/suggestions/slashMenu/index.ts";
import { createCodeBlock } from "#svelte/nodes/codeBlock/extension.ts";
import { CustomEmoji } from "#svelte/nodes/customEmoji/index.ts";
import {
  ExternalReference,
  getExternalReferenceAdapter,
} from "#svelte/nodes/externalReference/index.ts";
import {
  FileHandler,
  File as FileNode,
  FilePlaceholder,
  HandleFileInsertion,
  HandleFilePaste,
} from "#svelte/nodes/file/index.ts";
import { Image, ImagePlaceholder } from "#svelte/nodes/image/index.ts";
import { getImageLinkAdapter } from "#svelte/nodes/image/pasteLinks.ts";
import { getMentionAdapter, Mention } from "#svelte/nodes/mention/index.ts";
import { createQuote } from "#svelte/nodes/quote/extension.ts";
import { richTextLink, richTextStarterKit, sharedEmoji, typography } from "./sharedExtensions";

export interface CommentsPresetConfig {
  placeholder?: string;
  editorId?: string;
  onSend?: () => void;
  onEmptyEscape?: () => boolean;
  allowUploads?: boolean;
  contexts: Contexts;
}

export const getResolutionNotePreset = (
  config: Omit<CommentsPresetConfig, "allowUploads">,
): Extensions => {
  const {
    placeholder = m.common_forms_editor_placeholder(),
    editorId = "",
    onSend,
    onEmptyEscape,
    contexts,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    SlashCommandExtension.configure({ contexts }),
    Placeholder.configure({
      placeholder: () => placeholder,
    }),
    richTextStarterKit(),
    PasteMarkdown,
    richTextLink(),
    createCodeBlock(contexts),
    createQuote(contexts),
    typography(),
    Mention.configure({ contexts }),
    ExternalReference.configure({ contexts }),
    PasteExternalReferenceLinks.configure({ adapter: getExternalReferenceAdapter(contexts) }),
    PasteMentionLinks.configure({ resolveLink: getMentionAdapter(contexts)?.resolveLink }),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    sendBehavior.configure({ contexts, surface: "comments", onSend }),
  ];
};

export const getCommentsPreset = (config: CommentsPresetConfig): Extensions => {
  const { contexts, allowUploads = true } = config;

  return [
    ...getResolutionNotePreset(config),
    PasteImageLinks.configure({ adapter: getImageLinkAdapter(contexts) }),
    Image.configure({ contexts }),
    ...(allowUploads
      ? [
          FileNode.configure({ contexts }),
          FilePlaceholder.configure({ contexts }),
          ImagePlaceholder.configure({ contexts }),
          FileHandler.configure({
            allowedMimeTypes: [],
            onDrop: HandleFileInsertion,
            onPaste: HandleFilePaste,
            onValidationError: (errors) => {
              errors.forEach((error) => {
                toast.error(m.editor_files_validation_error(), {
                  position: "bottom-right",
                  description: error.reason,
                });
              });
            },
          }),
        ]
      : []),
  ];
};

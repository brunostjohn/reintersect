import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { m } from "@reintersect/copy/messages";
import {
  EditorIdExtension,
  EditorNavExtension,
  ignoreCmdEnter,
  PasteCleanup,
} from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import { toast } from "svelte-sonner";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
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

export interface PostsPresetConfig {
  editable?: boolean;
  placeholder?: string;
  editorId?: string;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onEmptyEscape?: () => boolean;
  contexts: Contexts;
}

export const getPostsPreset = (config: PostsPresetConfig): Extensions => {
  const {
    editable = true,
    placeholder = m.common_forms_editor_placeholder(),
    editorId = "",
    onEscapeStart,
    onEscapeEnd,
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
    PasteImageLinks.configure({ adapter: getImageLinkAdapter(contexts) }),
    richTextLink(),
    createCodeBlock(contexts),
    createQuote(contexts),
    typography(),
    FileNode.configure({ contexts }),
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    Mention.configure({ contexts }),
    ExternalReference.configure({ contexts }),
    PasteExternalReferenceLinks.configure({ adapter: getExternalReferenceAdapter(contexts) }),
    PasteMentionLinks.configure({ resolveLink: getMentionAdapter(contexts)?.resolveLink }),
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
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    ignoreCmdEnter,
    ...(editable
      ? [
          GlobalDragHandle.configure({
            dragHandleWidth: 20,
          }),
        ]
      : []),
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

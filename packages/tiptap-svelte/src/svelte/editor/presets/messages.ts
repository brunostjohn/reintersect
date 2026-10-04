import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { m } from "@reintersect/copy/messages";
import {
  EditorIdExtension,
  EditorNavExtension,
  PasteCleanup,
} from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { PasteCallClip } from "#svelte/editor/editorExtensions/pasteCallClip.ts";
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
  HandleFileValidationErrors,
} from "#svelte/nodes/file/index.ts";
import { Image, ImagePlaceholder } from "#svelte/nodes/image/index.ts";
import { getImageLinkAdapter } from "#svelte/nodes/image/pasteLinks.ts";
import { EditorMention } from "#svelte/nodes/mention/editorExtension.ts";
import { getMentionAdapter } from "#svelte/nodes/mention/index.ts";
import { Video, VideoPlaceholder } from "#svelte/nodes/video/index.ts";
import { VideoMoment } from "#svelte/nodes/videoMoment/index.ts";
import { richTextStarterKit } from "#svelte/readOnlyPresets/starterKits.ts";
import { richTextLink, sharedEmoji, typography } from "./sharedExtensions";

export interface MessagesPresetConfig {
  placeholder?: PlaceholderOption;
  editorId?: string;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onEmptyEscape?: () => boolean;
  onSend?: () => void;
  contexts: Contexts;
}

export const getMessagesPreset = (config: MessagesPresetConfig): Extensions => {
  const {
    placeholder = m.common_forms_editor_placeholder(),
    editorId = "",
    onEscapeStart,
    onEscapeEnd,
    onEmptyEscape,
    onSend,
    contexts,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    ...(getExternalReferenceAdapter(contexts)?.searchQueryOptions
      ? [
          SlashCommandExtension.configure({
            contexts,
            items: [],
            menuLabel: m.editor_slash_insert_reference_label(),
            dismissWhenEmpty: true,
          }),
        ]
      : []),
    Placeholder.configure({
      placeholder: () => (typeof placeholder === "function" ? placeholder() : placeholder),
    }),
    richTextStarterKit(),
    PasteMarkdown,
    PasteImageLinks.configure({ adapter: getImageLinkAdapter(contexts) }),
    richTextLink(),
    createCodeBlock(contexts),
    typography(),
    FileNode.configure({ contexts }),
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    VideoPlaceholder.configure({ contexts }),
    Video.configure({ contexts }),
    EditorMention.configure({ contexts }),
    VideoMoment.configure({ contexts }),
    ExternalReference.configure({ contexts }),
    PasteCallClip.configure({ adapter: getExternalReferenceAdapter(contexts) }),
    PasteExternalReferenceLinks.configure({ adapter: getExternalReferenceAdapter(contexts) }),
    PasteMentionLinks.configure({ resolveLink: getMentionAdapter(contexts)?.resolveLink }),
    FileHandler.configure({
      surface: "messages",
      allowedMimeTypes: [],
      onDrop: HandleFileInsertion,
      onPaste: HandleFilePaste,
      onValidationError: HandleFileValidationErrors,
    }),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
    sendBehavior.configure({ contexts, surface: "messages", onSend }),
  ];
};

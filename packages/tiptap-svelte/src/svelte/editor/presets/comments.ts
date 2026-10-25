import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { m } from "@reintersect/copy/messages";
import { EditorIdExtension, PasteCleanup } from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import { appReferenceClaimsOf } from "#svelte/editor/editorExtensions/appReferenceClaims.ts";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { LinkHoverPreview } from "#svelte/editor/editorExtensions/linkHoverPreview.ts";
import { PasteCallClip } from "#svelte/editor/editorExtensions/pasteCallClip.ts";
import { PasteExternalReferenceLinks } from "#svelte/editor/editorExtensions/pasteExternalReferenceLinks.ts";
import { PasteImageLinks } from "#svelte/editor/editorExtensions/pasteImageLinks.ts";
import { PasteMarkdown } from "#svelte/editor/editorExtensions/pasteMarkdown.ts";
import { PasteReferenceMenu } from "#svelte/editor/editorExtensions/pasteReferenceMenu.ts";
import { SlashCommandExtension } from "#svelte/editor/suggestions/slashMenu/index.ts";
import { AgentBlock } from "#svelte/nodes/agentBlock/extension.ts";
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
import { IntegrationBlock } from "#svelte/nodes/integrationBlock/extension.ts";
import { EditorMention } from "#svelte/nodes/mention/editorExtension.ts";
import { getMentionAdapter } from "#svelte/nodes/mention/index.ts";
import { Poll } from "#svelte/nodes/poll/extension.ts";
import { createQuote } from "#svelte/nodes/quote/extension.ts";
import { ReferenceBlock } from "#svelte/nodes/referenceBlock/extension.ts";
import { getSvelteTableExtensions } from "#svelte/nodes/table/extension.ts";
import { Video, VideoPlaceholder } from "#svelte/nodes/video/index.ts";
import { VideoMoment } from "#svelte/nodes/videoMoment/index.ts";
import { VoiceMemo } from "#svelte/nodes/voiceMemo/index.ts";
import { richTextStarterKit } from "#svelte/readOnlyPresets/starterKits.ts";
import { richTextLink, sharedEmoji, typography } from "./sharedExtensions";

export interface CommentsPresetConfig {
  placeholder?: PlaceholderOption;
  editorId?: string;
  onSend?: () => void;
  onEmptyEscape?: () => boolean;
  allowUploads?: boolean;
  mentions?: boolean;
  tables?: boolean;
  integrationBlocks?: boolean;
  contexts: Contexts;
}

export interface CommentsPresetOptions {
  referenceBlocks?: boolean;
}

export const getResolutionNotePreset = (
  config: Omit<CommentsPresetConfig, "allowUploads">,
  { referenceBlocks = false }: CommentsPresetOptions = {},
): Extensions => {
  const {
    placeholder = m.common_forms_editor_placeholder(),
    editorId = "",
    onSend,
    mentions = true,
    onEmptyEscape,
    contexts,
  } = config;
  const referenceAdapter = getExternalReferenceAdapter(contexts);
  const resolveLink = getMentionAdapter(contexts)?.resolveLink;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    SlashCommandExtension.configure({ contexts }),
    Placeholder.configure({
      placeholder: () => (typeof placeholder === "function" ? placeholder() : placeholder),
    }),
    richTextStarterKit(),
    PasteMarkdown,
    richTextLink(),
    createCodeBlock(contexts),
    createQuote(contexts),
    typography(),
    ...(mentions ? [EditorMention.configure({ contexts })] : []),
    ExternalReference.configure({ contexts }),
    PasteCallClip.configure({ adapter: referenceAdapter }),
    ...(referenceBlocks
      ? [
          ReferenceBlock.configure({ contexts }),
          PasteReferenceMenu.configure({ contexts }),
          PasteExternalReferenceLinks.configure({ adapter: referenceAdapter, urls: false }),
          ...(mentions
            ? [
                PasteMentionLinks.configure({
                  resolveLink,
                  deferToReferences: (url) => referenceAdapter?.parseAppUrl?.(url) !== undefined,
                }),
              ]
            : []),
        ]
      : [
          PasteExternalReferenceLinks.configure({
            adapter: referenceAdapter,
            appReferences: appReferenceClaimsOf(contexts),
          }),
          ...(mentions ? [PasteMentionLinks.configure({ resolveLink })] : []),
        ]),
    LinkHoverPreview.configure({ contexts }),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    sendBehavior.configure({ contexts, surface: "comments", onSend }),
  ];
};

export const getCommentsPreset = (config: CommentsPresetConfig): Extensions => {
  const { contexts, allowUploads = true, tables = true, integrationBlocks = true } = config;

  return [
    ...getResolutionNotePreset(config, { referenceBlocks: true }),
    Poll.configure({ contexts }),
    ...(tables ? getSvelteTableExtensions() : []),
    PasteImageLinks.configure({ adapter: getImageLinkAdapter(contexts) }),
    Image.configure({ contexts }),
    VideoMoment.configure({ contexts }),
    AgentBlock.configure({ contexts }),
    ...(integrationBlocks ? [IntegrationBlock.configure({ contexts })] : []),
    ...(allowUploads
      ? [
          FileNode.configure({ contexts }),
          FilePlaceholder.configure({ contexts }),
          ImagePlaceholder.configure({ contexts }),
          VideoPlaceholder.configure({ contexts }),
          Video.configure({ contexts }),
          VoiceMemo,
          FileHandler.configure({
            surface: "comments",
            allowedMimeTypes: [],
            onDrop: HandleFileInsertion,
            onPaste: HandleFilePaste,
            onValidationError: HandleFileValidationErrors,
          }),
        ]
      : []),
  ];
};

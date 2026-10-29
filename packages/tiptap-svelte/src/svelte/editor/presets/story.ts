import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { m } from "@reintersect/copy/messages";
import {
  EditorIdExtension,
  EditorNavExtension,
  ignoreCmdEnter,
  PasteCleanup,
} from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import Placeholder from "@tiptap/extension-placeholder";
import { Array } from "effect";
import GlobalDragHandle from "tiptap-extension-global-drag-handle";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
} from "#svelte/editor/editorExtensions/index.ts";
import { LinkHoverPreview } from "#svelte/editor/editorExtensions/linkHoverPreview.ts";
import { PasteCallClip } from "#svelte/editor/editorExtensions/pasteCallClip.ts";
import { PasteExternalReferenceLinks } from "#svelte/editor/editorExtensions/pasteExternalReferenceLinks.ts";
import { PasteImageLinks } from "#svelte/editor/editorExtensions/pasteImageLinks.ts";
import { PasteMarkdown } from "#svelte/editor/editorExtensions/pasteMarkdown.ts";
import { PasteReferenceMenu } from "#svelte/editor/editorExtensions/pasteReferenceMenu.ts";
import { StoryGateBoundaryGuard } from "#svelte/editor/editorExtensions/story/gateBoundaryGuard.ts";
import { HiddenAnchors } from "#svelte/editor/editorExtensions/story/hiddenAnchors.ts";
import { StoryDragGuard } from "#svelte/editor/editorExtensions/story/storyDragGuard.ts";
import { StoryOffstage } from "#svelte/editor/editorExtensions/story/storyOffstage.ts";
import { StripLocalProvenance } from "#svelte/editor/editorExtensions/story/stripLocalProvenance.ts";
import { blocks } from "#svelte/editor/suggestions/slashMenu/blocks.ts";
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
import { createQuote } from "#svelte/nodes/quote/extension.ts";
import { ReferenceBlock } from "#svelte/nodes/referenceBlock/extension.ts";
import { getStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
import { storyAgentSlashItems } from "#svelte/nodes/story/agentPrompt/slashItem.ts";
import { getStoryNodeExtensions } from "#svelte/nodes/story/extensions.ts";
import { StoryProvenance } from "#svelte/nodes/story/provenance/extension.ts";
import { getSvelteTableExtensions } from "#svelte/nodes/table/extension.ts";
import { Video, VideoPlaceholder } from "#svelte/nodes/video/index.ts";
import { storyStarterKit } from "#svelte/readOnlyPresets/starterKits.ts";
import { PassageAnchors } from "#svelte/textReactions/passageAnchorState.ts";
import { richTextLink, sharedEmoji, typography } from "./sharedExtensions";

const SELF_PLACEHOLDER_NODES: ReadonlyArray<string> = [STORY_NODE.title, STORY_NODE.agentPrompt];

export interface StoryPresetConfig {
  editable?: boolean;
  placeholder?: PlaceholderOption;
  editorId?: string;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onEmptyEscape?: () => boolean;
  contexts: Contexts;
}

export const getStoryPreset = (config: StoryPresetConfig): Extensions => {
  const {
    editable = true,
    placeholder = m.editor_stories_body_placeholder(),
    editorId = "",
    onEscapeStart,
    onEscapeEnd,
    onEmptyEscape,
    contexts,
  } = config;
  const referenceAdapter = getExternalReferenceAdapter(contexts);
  const resolveLink = getMentionAdapter(contexts)?.resolveLink;
  const bodyPlaceholder = () => (typeof placeholder === "function" ? placeholder() : placeholder);

  return [
    EditorIdExtension.configure({ editorId }),
    SlashCommandExtension.configure({
      contexts,
      items: [...blocks, ...storyAgentSlashItems(getStoryEditorAdapter(contexts))],
      excludedNodes: [STORY_NODE.title],
    }),
    Placeholder.configure({
      placeholder: ({ node }) =>
        Array.contains(SELF_PLACEHOLDER_NODES, node.type.name) ? "" : bodyPlaceholder(),
    }),
    storyStarterKit(),
    PasteMarkdown,
    PasteImageLinks.configure({ adapter: getImageLinkAdapter(contexts) }),
    richTextLink(),
    createCodeBlock(contexts),
    createQuote(contexts),
    ...getSvelteTableExtensions(),
    typography(),
    FileNode.configure({ contexts }),
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    VideoPlaceholder.configure({ contexts }),
    Video.configure({ contexts }),
    EditorMention.configure({ contexts }),
    ExternalReference.configure({ contexts }),
    PasteCallClip.configure({ adapter: referenceAdapter }),
    ReferenceBlock.configure({ contexts }),
    PasteReferenceMenu.configure({ contexts }),
    PasteExternalReferenceLinks.configure({ adapter: referenceAdapter, urls: false }),
    PasteMentionLinks.configure({
      resolveLink,
      deferToReferences: (url) => referenceAdapter?.parseAppUrl?.(url) !== undefined,
    }),
    LinkHoverPreview.configure({ contexts }),
    FileHandler.configure({
      surface: "unknown",
      allowedMimeTypes: [],
      onDrop: HandleFileInsertion,
      onPaste: HandleFilePaste,
      onValidationError: HandleFileValidationErrors,
    }),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    StoryProvenance.configure({ contexts }),
    ...getStoryNodeExtensions(contexts),
    StoryOffstage,
    HiddenAnchors,
    StoryGateBoundaryGuard,
    PassageAnchors,
    StripLocalProvenance,
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    ignoreCmdEnter,
    ...(editable ? [GlobalDragHandle.configure({ dragHandleWidth: 20 }), StoryDragGuard] : []),
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

export type { Mentionable, MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
export type * from "@tiptap/extension-link";
export type * from "@tiptap/starter-kit";
export type { OpenReferencePaste } from "#svelte/editor/editorExtensions/referencePasteState.ts";
export type {
  StoryAwareness,
  StoryAwarenessProvider,
  StoryCollaborator,
} from "#svelte/editor/editorExtensions/story/types.ts";
export type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/index.ts";
export type { EditorDerivedRef } from "#svelte/editorState/editorDerived.svelte.ts";
export type * from "#svelte/marks/provenance/types.ts";
export type { NavigationTarget } from "#svelte/navigation/types.ts";
export type {
  PollActions,
  PollActionsAdapter,
  PollActionsOptions,
  PollArgs,
  PollData,
  PollDataAdapter,
  PollOptionData,
  PollVoteData,
} from "#svelte/nodes/poll/types.ts";
export type {
  EmbedMediaUrls,
  ScreenStudioMediaOptions,
} from "#svelte/nodes/referenceBlock/embed/types.ts";
export type { ReferenceContextData, ReferenceHost } from "#svelte/nodes/referenceBlock/types.ts";
export type { PassageAnchorEntry } from "#svelte/textReactions/types.ts";
export type { TiptapConfig, TiptapFocusPosition } from "./editor/types";
export type { FileOptions, ReplaceFileOptions, SetFileOptions } from "./nodes/file/fileNode";
export type { FilePlaceholderOptions } from "./nodes/file/filePlaceholderNode";
export type { CustomImageOptions } from "./nodes/image/extension";
export type { ImagePlaceholderOptions } from "./nodes/image/imagePlaceholderNode";
export {
  type ContentHeightRegime,
  DESKTOP_REGIME,
  estimateBlockHeight,
  getContentStatus,
  PHONE_REGIME,
  takeBlocksWithinHeight,
  takeTopLevelBlocks,
  trimJsonContent,
} from "@reintersect/tiptap/isomorphic";
export * from "#svelte/adapters/contentHydration.svelte.ts";
export * from "#svelte/adapters/contentMutations.ts";
export * from "#svelte/adapters/queryAdapter.svelte.ts";
export * from "#svelte/adapters/reactiveQuery.ts";
export { PasteReferenceMenu } from "#svelte/editor/editorExtensions/pasteReferenceMenu.ts";
export { parseReferencePaste } from "#svelte/editor/editorExtensions/referencePasteTarget.ts";
export {
  STORY_GATE_BOUNDARY_GUARD_VERSION,
  StoryGateBoundaryGuard,
  storyEditorGuards,
} from "#svelte/editor/editorExtensions/story/gateBoundaryGuard.ts";
export { useGateContext } from "#svelte/editor/editorExtensions/story/gateContext.svelte.ts";
export { HiddenAnchors } from "#svelte/editor/editorExtensions/story/hiddenAnchors.ts";
export {
  renderStoryCaret,
  renderStorySelection,
  STORY_CARET_CLASS,
  STORY_CARET_LABEL_CLASS,
  STORY_CARET_SELECTION_CLASS,
  type StoryCaretUser,
  StoryCaretUserSchema,
  storyCaretColor,
} from "#svelte/editor/editorExtensions/story/storyCaret.ts";
export {
  STORY_NOT_DRAGGABLE_CLASS,
  StoryDragGuard,
} from "#svelte/editor/editorExtensions/story/storyDragGuard.ts";
export { StripLocalProvenance } from "#svelte/editor/editorExtensions/story/stripLocalProvenance.ts";
export { getStoryPreset, type StoryPresetConfig } from "#svelte/editor/presets/story.ts";
export {
  getStoryCollaboration,
  type StoryCollaborationOptions,
} from "#svelte/editor/presets/storyCollaboration.ts";
export * from "#svelte/editor/suggestions/referencePasteMenu/index.ts";
export { blocks as slashMenuBlocks } from "#svelte/editor/suggestions/slashMenu/blocks.ts";
export * from "#svelte/editor/suggestions/slashMenu/integration/index.ts";
export { default as CitationExcerpt } from "#svelte/marks/provenance/CitationExcerpt.svelte";
export {
  setCitationDataAdapter,
  useCitationDataAdapter,
} from "#svelte/marks/provenance/citationAdapter.ts";
export { provideDecisionContext } from "#svelte/marks/provenance/decisionContext.ts";
export {
  AGENT_BLOCK_FRAME_CLASS,
  AgentBlock,
  type AgentBlockAdapter,
  type AgentBlockBodyProps,
  AgentBlockFallback,
  AgentBlockFrame,
  AgentBlockNode,
  getAgentBlockAdapter,
  setAgentBlockAdapter,
  useOptionalAgentBlockAdapter,
} from "#svelte/nodes/agentBlock/index.ts";
export { default as InteractiveCodeBlock } from "#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
export {
  type CustomEmojiAdapter,
  type CustomEmojiAdderData,
  CustomEmojiCard,
  type CustomEmojiCircleData,
  type CustomEmojiDataAdapter,
  type CustomEmojiPickSurface,
  type CustomEmojiRecord,
  type CustomEmojiSource,
  getCustomEmojiAdapter,
  StaticCustomEmoji,
  setCustomEmojiAdapter,
  setCustomEmojiDataAdapter,
  useCustomEmojiAdapter,
  useCustomEmojiDataAdapter,
  useOptionalCustomEmojiAdapter,
} from "#svelte/nodes/customEmoji/index.ts";
export * from "#svelte/nodes/externalReference/index.ts";
export { type FileHandlerStorage, hasActiveVideoUploads } from "#svelte/nodes/file/fileHandler.ts";
export { default as StaticImage } from "#svelte/nodes/image/components/StaticImage.svelte";
export {
  type MediaAdapter,
  type MediaDownloads,
  setMediaAdapter,
  useMediaAdapter,
} from "#svelte/nodes/image/mediaAdapter.ts";
export { setImageLinkAdapter } from "#svelte/nodes/image/pasteLinks.ts";
export {
  ATTACHMENT_THUMB_SRCSET_WIDTHS,
  ATTACHMENT_THUMB_WIDTH,
  type AttachmentImageOptions,
  type AttachmentPageUrlOptions,
  type AttachmentPictureSource,
  type AttachmentPictureSources,
  type AttachmentPictureSourcesOptions,
  type AttachmentVariantResolver,
  type AttachmentVariantUrlOptions,
  attachmentFileUrl,
  attachmentImageSizes,
  attachmentPageUrl,
  attachmentThumbSrcSet,
  attachmentThumbUrl,
  attachmentVariantUrl,
  attachmentViewerUrl,
  buildAttachmentPictureSources,
  type ImageColumn,
  isFileUploadSrc,
  type LargestVariantOptions,
  largestVariantUrl,
  type VariantSrcSetOptions,
  variantSrcSet,
} from "#svelte/nodes/image/pictureSources.ts";
export * from "#svelte/nodes/linkPreview/index.ts";
export {
  setPollActionsAdapter,
  setPollDataAdapter,
  usePollActionsAdapter,
  usePollDataAdapter,
} from "#svelte/nodes/poll/dataAdapter.ts";
export { screenStudioMediaUrl } from "#svelte/nodes/referenceBlock/embed/poster.ts";
export { ReferenceBlock } from "#svelte/nodes/referenceBlock/extension.ts";
export { default as ReferenceBlockNode } from "#svelte/nodes/referenceBlock/ReferenceBlockNode.svelte";
export {
  referenceContextKey,
  referenceContextsByKey,
  setReferenceHost,
  useReferenceHost,
} from "#svelte/nodes/referenceBlock/referenceHost.ts";
export {
  getStoryEditorAdapter,
  getStoryNodeExtensions,
  STORY_MESSAGE_RUN_GONE_ATTRIBUTE,
  type StoryAgentNoun,
  type StoryAskInput,
  type StoryBlockRun,
  type StoryEditorAdapter,
  StoryEndSpace,
  type StoryGateChoice,
  type StoryGateContent,
  type StoryGateLabel,
  type StoryGatePerson,
  type StoryGateRange,
  type StoryGateTarget,
  type StoryLiveBlockProps,
  type StoryMessageRunProps,
  type StoryReactInput,
  type StoryRetryInput,
  type StoryRunState,
  StoryStaticBody,
  type StorySteerInput,
  setStoryEditorAdapter,
  useStoryEditorAdapter,
} from "#svelte/nodes/story/index.ts";
export { getAssetUrl, getVideoThumbnailUrl } from "#svelte/nodes/utils.ts";
export {
  type FromRefreshableAdapter,
  provideVideoPlayerRegistry,
  type RefreshableQuery,
  refreshableQuery,
  StaticVideo,
  setVideoAdapter,
  setVideoMomentActions,
  useVideoAdapter,
  useVideoMomentActions,
  useVideoPlayerRegistry,
  type VideoAdapter,
  type VideoAssetArgs,
  type VideoAssetData,
  VideoAssetPlayer,
  type VideoMomentActions,
  type VideoMomentOpenResult,
  type VideoMomentQuote,
  type VideoMomentReactionsArgs,
  type VideoMomentReactOptions,
  type VideoMomentReplySource,
  type VideoMomentUnreactOptions,
  VideoNode,
  type VideoOutcome,
  type VideoPlayback,
  type VideoPlaybackArgs,
  type VideoPlaybackStatus,
  VideoPlayerRegistry,
  type VideoPlayStartSource,
  type VideoSurfaceKind,
  type VideoTranscript,
  type VideoTranscriptArgs,
  type VideoTranscriptStatus,
} from "#svelte/nodes/video/index.ts";
export {
  VideoUploadSession,
  type VideoUploadStatus,
} from "#svelte/nodes/video/upload/videoUploadSession.svelte.ts";
export {
  StaticVideoMoment,
  VideoMomentChip,
  VideoMomentNode,
} from "#svelte/nodes/videoMoment/index.ts";
export { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
export * from "#svelte/staticRenderer/anchorHighlights.ts";
export { closestAnchorContainer } from "#svelte/staticRenderer/quoteProvenance.ts";
export {
  type CreateEditorAnchorControllerOptions,
  createEditorAnchorController,
} from "#svelte/textReactions/editorAnchorController.ts";
export { storyPassageAnchorFromSelection } from "#svelte/textReactions/passageAnchor.ts";
export { PassageAnchors } from "#svelte/textReactions/passageAnchorState.ts";
export { type ClipboardPayload, writeClipboardPayload } from "./clipboard";
export { contentToClipboardPayload } from "./contentToClipboardPayload";
export { contentToPlainText } from "./contentToPlainText";
export { createTiptap, TiptapController } from "./editor/createTiptap.svelte";
export { getDocStatus } from "./editor/docStatus";
export {
  isSharedCallUrl,
  type ResolvedCallReference,
  resolveSharedCall,
} from "./editor/editorExtensions/callReferenceResolve";
export {
  SEND_BEHAVIOR_CONTEXT_KEY,
  type SendBehaviorContext,
  type SendSurface,
} from "./editor/editorExtensions/sendBehaviorContext";
export { getSvelteExtensions, type SvelteExtensionOptions } from "./editor/extensions";
export {
  READ_ONLY_COMPACT_CONFIG,
  READ_ONLY_RICH_TEXT_CONFIG,
  READ_ONLY_TITLE_CONFIG,
} from "./editor/presets/presets";
export { default as Tiptap } from "./editor/Tiptap.svelte";
export { default as TiptapPlaceholder } from "./editor/TiptapPlaceholder.svelte";
export { default as LinkEditBlock } from "./editor/ui/linkMenu/LinkEditBlock.svelte";
export {
  type CopyLinkMutationOptions,
  type DownloadImageMutationOptions,
  type DownloadMutationOptions,
  UPLOAD_PROVIDER_CONTEXT_KEY,
  type UploadMutationOptions,
  type UploadProviderContext,
  type UploadVariables,
  type VideoUploadCompleteFailure,
  type VideoUploadCreateFailure,
  type VideoUploadFailure,
  type VideoUploadFailureCategory,
  type VideoUploadProvider,
  type VideoUploadRequest,
  type VideoUploadSizeBucket,
  type VideoUploadTarget,
} from "./nodes/file/uploadProviderContext";
export {
  type ActorImageOptions,
  type AgentConversationMentionData,
  type AppMentionAdapter,
  type AppMentionApp,
  actorImageUrl,
  type CircleCardExtraProps,
  type CircleCardExtras,
  type CircleMentionData,
  conversationTitleContent,
  conversationTitleLabel,
  DecisionMentionCard,
  getMentionDisplayLabel,
  getMentionPinnedItems,
  InteractiveMention,
  isViewerTimeZone,
  LocalTime,
  type MentionActorData,
  type MentionAdapter,
  MentionCardSkeleton,
  type MentionDataAdapter,
  MentionErrorCard,
  type MentionImageResolver,
  type MentionItemResolver,
  type MentionLinkResolver,
  type MentionMemoryEntity,
  type MentionMemoryFact,
  MentionMemoryFacts,
  type MentionPinnedItem,
  type MentionPinnedItems,
  type MentionSearchFn,
  type MentionSearchOptions,
  type MentionTargetArgs,
  MentionUnavailableCard,
  matchPinnedItems,
  type PersonCardExtraProps,
  type PersonCardExtras,
  PersonMentionCard,
  type PersonMentionData,
  type PersonMentionSharedCircle,
  PostMentionCard,
  type PostMentionCircleData,
  type PostMentionData,
  ReplyMentionCard,
  setAppMentionAdapter,
  setCircleCardExtras,
  setMentionAdapter,
  setMentionDataAdapter,
  setMentionPinnedItems,
  setPersonCardExtras,
  useMentionAdapter,
  useMentionDataAdapter,
  useOptionalMentionAdapter,
  useOptionalMentionPinnedItems,
} from "./nodes/mention";
export {
  callQuoteRecapHref,
  getQuoteNavigation,
  type QuoteNavigation,
  setQuoteNavigation,
} from "./nodes/quote";
export {
  getRichContentActionRegistry,
  type RichContentAction,
  type RichContentActionFactory,
  RichContentActionRegistry,
  setRichContentActionRegistry,
  useRichContentActions,
} from "./richContentActions";
export {
  getRichContentInteractive,
  type RichContentInteractive,
  setRichContentInteractive,
  useRichContentInteractive,
} from "./richContentInteractive";
export {
  type AnchorTextIndex,
  anchorFromRange,
  buildAnchorTextIndex,
  rangeFromAnchor,
  snapRangeToWords,
} from "./staticRenderer/anchorTextWalker";
export { buildClipboardPayload } from "./staticRenderer/copyCanonicalizer";
export { default as MaybeStaticContent } from "./staticRenderer/MaybeStaticContent.svelte";

import type { Extensions } from "@tiptap/core";
import type { PresetConfig, PresetType } from "#svelte/editor/presets/presets.ts";
import {
  getDecisionDetailsExtensions,
  getStoryExtensions,
  getTableExtensions,
  MediaPlaceholder,
  Provenance,
  Quote as QuoteBase,
  ReadOnlyEmoji,
  ReferenceBlock as ReferenceBlockBase,
  STORY_GATE_MARK,
} from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";
import { AgentBlock } from "#svelte/nodes/agentBlock/extension.ts";
import { createCodeBlock } from "#svelte/nodes/codeBlock/extension.ts";
import { CustomEmoji } from "#svelte/nodes/customEmoji/extension.ts";
import { ExternalReference } from "#svelte/nodes/externalReference/extension.ts";
import { File as FileNode } from "#svelte/nodes/file/fileNode.ts";
import { FilePlaceholder } from "#svelte/nodes/file/filePlaceholderNode.ts";
import { Image } from "#svelte/nodes/image/extension.ts";
import { ImagePlaceholder } from "#svelte/nodes/image/imagePlaceholderNode.ts";
import { IntegrationBlock } from "#svelte/nodes/integrationBlock/extension.ts";
import { Mention } from "#svelte/nodes/mention/extension.ts";
import { Poll } from "#svelte/nodes/poll/extension.ts";
import { StaticGateMark } from "#svelte/nodes/story/gate/extension.ts";
import { Video } from "#svelte/nodes/video/videoNode.ts";
import { VideoPlaceholder } from "#svelte/nodes/video/videoPlaceholderNode.ts";
import { VideoMoment } from "#svelte/nodes/videoMoment/extension.ts";
import { VoiceMemo } from "#svelte/nodes/voiceMemo/extension.ts";
import {
  agentPromptStarterKit,
  readOnlyLink,
  richTextStarterKit,
  storyStarterKit,
  titleStarterKit,
} from "./starterKits";

interface PostsSchemaOptions {
  referenceBlocks: boolean;
  polls: boolean;
  integrationBlocks: boolean;
}

interface NoteSchemaOptions {
  mentions: boolean;
  referenceBlocks: boolean;
}

const Quote = QuoteBase().baseNodeCreate({ atom: true });

const ReferenceBlock = ReferenceBlockBase().baseNodeCreate();

const postsSchema = ({ referenceBlocks, polls, integrationBlocks }: PostsSchemaOptions) => [
  richTextStarterKit(),
  MediaPlaceholder,
  readOnlyLink(),
  createCodeBlock(new Map()),
  Quote,
  ...(polls ? [Poll] : []),
  ...(integrationBlocks ? [IntegrationBlock] : []),
  ...(referenceBlocks ? getTableExtensions() : []),
  FileNode,
  FilePlaceholder,
  ImagePlaceholder,
  Image,
  VideoPlaceholder,
  Video,
  VoiceMemo,
  Mention,
  VideoMoment,
  ExternalReference,
  ...(referenceBlocks ? [ReferenceBlock] : []),
  ReadOnlyEmoji,
  CustomEmoji,
];

const noteSchema = ({ mentions, referenceBlocks }: NoteSchemaOptions) => [
  richTextStarterKit(),
  readOnlyLink(),
  createCodeBlock(new Map()),
  Quote,
  ...(mentions ? [Mention] : []),
  ExternalReference,
  ...(referenceBlocks ? [ReferenceBlock] : []),
  ReadOnlyEmoji,
  CustomEmoji,
];

const readOnlyPresets = {
  posts: () => postsSchema({ referenceBlocks: true, polls: true, integrationBlocks: true }),
  decisions: () => [
    ...postsSchema({ referenceBlocks: false, polls: false, integrationBlocks: false }),
    Provenance().baseMarkCreate(),
    ...getDecisionDetailsExtensions(),
  ],
  messages: () => [
    richTextStarterKit(),
    MediaPlaceholder,
    readOnlyLink(),
    createCodeBlock(new Map()),
    IntegrationBlock,
    FileNode,
    FilePlaceholder,
    ImagePlaceholder,
    Image,
    VideoPlaceholder,
    Video,
    VoiceMemo,
    Mention,
    VideoMoment,
    ExternalReference,
    ReferenceBlock,
    ReadOnlyEmoji,
    CustomEmoji,
  ],
  comments: ({ mentions = true, allowUploads = true, tables = true }) => [
    ...noteSchema({ mentions, referenceBlocks: true }),
    Poll,
    ...(tables ? getTableExtensions() : []),
    MediaPlaceholder,
    Image,
    VideoMoment,
    AgentBlock,
    IntegrationBlock,
    ...(allowUploads
      ? [FileNode, FilePlaceholder, ImagePlaceholder, VideoPlaceholder, Video, VoiceMemo]
      : []),
  ],
  resolutionNote: ({ mentions = true }) => noteSchema({ mentions, referenceBlocks: false }),
  title: () => [titleStarterKit(), ReadOnlyEmoji, CustomEmoji],
  agentPrompt: () => [
    agentPromptStarterKit(),
    Mention,
    ExternalReference,
    ReadOnlyEmoji,
    CustomEmoji,
  ],
  story: () => [
    storyStarterKit(),
    MediaPlaceholder,
    readOnlyLink(),
    createCodeBlock(new Map()),
    Quote,
    ...getTableExtensions(),
    FileNode,
    FilePlaceholder,
    ImagePlaceholder,
    Image,
    VideoPlaceholder,
    Video,
    Mention,
    ExternalReference,
    ReferenceBlock,
    ReadOnlyEmoji,
    CustomEmoji,
    Provenance().baseMarkCreate(),
    ...Array.map(getStoryExtensions(), (extension) =>
      extension.name === STORY_GATE_MARK ? StaticGateMark : extension,
    ),
  ],
} satisfies Record<PresetType, (config: PresetConfig) => Extensions>;

export const getReadOnlyPresetExtensions = (type: PresetType, config: PresetConfig) =>
  readOnlyPresets[type](config);

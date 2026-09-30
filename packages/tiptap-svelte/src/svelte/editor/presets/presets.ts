import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { getAgentPromptPreset } from "./agentPrompt";
import { getCommentsPreset, getResolutionNotePreset } from "./comments";
import { getDecisionsPreset } from "./decisions";
import { getMessagesPreset } from "./messages";
import { getPostsPreset } from "./posts";
import { getTitlePreset } from "./title";

export interface PresetConfig {
  autofocus?: boolean | "start" | "end" | "all" | number;
  editable?: boolean;
  placeholder?: PlaceholderOption;
  compactProse?: boolean;
  editorId?: string;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onSend?: () => void;
  onEmptyEscape?: () => boolean;
  onModSend?: () => boolean;
  disableDefaultExtensions?: boolean;
  allowUploads?: boolean;
  mentions?: boolean;
  tables?: boolean;
  slashCommands?: SlashMenuItem[];
}

export type PresetType = TiptapContentType;
export type PresetCallback = (config: PresetConfig & { contexts: Contexts }) => Extensions;

export const READ_ONLY_TITLE_CONFIG: PresetConfig = {
  autofocus: false,
  disableDefaultExtensions: true,
};
export const READ_ONLY_RICH_TEXT_CONFIG: PresetConfig = { autofocus: false };
export const READ_ONLY_COMPACT_CONFIG: PresetConfig = { compactProse: true };

const presetCallbacks = {
  decisions: getDecisionsPreset,
  messages: getMessagesPreset,
  posts: getPostsPreset,
  comments: getCommentsPreset,
  resolutionNote: getResolutionNotePreset,
  title: getTitlePreset,
  agentPrompt: getAgentPromptPreset,
} as const;

export const getPresetExtensions = (
  type: PresetType,
  contexts: Contexts,
  config: PresetConfig,
): Extensions => presetCallbacks[type]({ ...config, contexts });

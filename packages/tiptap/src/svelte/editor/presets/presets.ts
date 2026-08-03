import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import type { Contexts } from "#lib/svelte/index.ts";
import type { IgnoreEnterCondition } from "#svelte/editor/types.ts";
import { getCommentsPreset } from "./comments";
import { getMessagesPreset } from "./messages";
import { getPostsPreset } from "./posts";
import { getTitlePreset } from "./title";

export interface PresetConfig {
  autofocus?: boolean | "start" | "end" | "all" | number;
  editable?: boolean;
  placeholder?: string;
  compactProse?: boolean;
  editorId?: string;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onSend?: () => void;
  disableDefaultExtensions?: boolean;
  ignoreCmdEnter?: boolean;
  ignoreEnter?: IgnoreEnterCondition;
  shiftEnterIsNewLine?: boolean;
}

export type PresetType = TiptapContentType;
export type PresetCallback = (config: PresetConfig & { contexts: Contexts }) => Extensions;

const presetCallbacks = {
  messages: getMessagesPreset,
  posts: getPostsPreset,
  comments: getCommentsPreset,
  title: getTitlePreset,
} as const;

export const getPresetExtensions = (
  type: PresetType,
  contexts: Contexts,
  config: PresetConfig,
): Extensions => presetCallbacks[type]({ ...config, contexts });

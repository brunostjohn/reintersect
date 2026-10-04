import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { m } from "@reintersect/copy/messages";
import {
  EditorIdExtension,
  EditorNavExtension,
  ignoreCmdEnter,
} from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import { collapseSelectionOnEscape, ignoreEnter } from "#svelte/editor/editorExtensions/index.ts";
import { CustomEmoji } from "#svelte/nodes/customEmoji/index.ts";
import { titleStarterKit } from "#svelte/readOnlyPresets/starterKits.ts";
import { sharedEmoji, typography } from "./sharedExtensions";

export interface TitlePresetConfig {
  placeholder?: PlaceholderOption;
  editorId?: string;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onEmptyEscape?: () => boolean;
  contexts: Contexts;
}

export const getTitlePreset = (config: TitlePresetConfig): Extensions => {
  const {
    placeholder = m.editor_title_placeholder(),
    editorId = "",
    onIgnoredEnter,
    onEscapeStart,
    onEscapeEnd,
    contexts,
    onEmptyEscape,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    Placeholder.configure({
      placeholder: () => (typeof placeholder === "function" ? placeholder() : placeholder),
    }),
    titleStarterKit(),
    typography(),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    ignoreEnter.configure({ onIgnoredEnter }),
    ignoreCmdEnter,
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

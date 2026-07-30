import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { EditorIdExtension, EditorNavExtension, ignoreCmdEnter } from "#isomorphic/index.ts";
import { collapseSelectionOnEscape, ignoreEnter } from "#svelte/editor/editorExtensions/index.ts";
import { emojiSuggestion } from "#svelte/editor/suggestions/emoji/index.ts";

export interface TitlePresetConfig {
  placeholder?: string;
  editorId?: string;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  contexts: Contexts;
}

export const getTitlePreset = (config: TitlePresetConfig): Extensions => {
  const {
    placeholder = "What is this post about?",
    editorId = "",
    onIgnoredEnter,
    onEscapeStart,
    onEscapeEnd,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    Placeholder.configure({
      placeholder: () => placeholder,
    }),
    StarterKit.configure({
      heading: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      bold: false,
      link: false,
      italic: false,
      underline: false,
      strike: false,
      code: false,
    }),
    Typography.configure({}),
    Emoji.configure({ suggestion: emojiSuggestion }),
    collapseSelectionOnEscape,
    ignoreEnter.configure({ onIgnoredEnter }),
    ignoreCmdEnter,
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

import { memoExtension } from "@reintersect/tiptap/isomorphic";
import { Emoji } from "@reintersect/tiptap/isomorphic/emojiExtension";
import { Typography } from "@tiptap/extension-typography";
import { linkWithKeyboardShortcut } from "#svelte/editor/editorExtensions/index.ts";
import { emojiSuggestion } from "#svelte/editor/suggestions/emoji/index.ts";
import { RICH_TEXT_LINK_OPTIONS } from "#svelte/readOnlyPresets/starterKits.ts";

export const richTextLink = memoExtension(() =>
  linkWithKeyboardShortcut.configure(RICH_TEXT_LINK_OPTIONS),
);

export const typography = memoExtension(() => Typography.configure({}));

export const sharedEmoji = memoExtension(() => Emoji.configure({ suggestion: emojiSuggestion }));

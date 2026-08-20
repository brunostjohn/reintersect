import { Emoji, memoExtension } from "@reintersect/tiptap/isomorphic";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { linkWithKeyboardShortcut } from "#svelte/editor/editorExtensions/index.ts";
import { emojiSuggestion } from "#svelte/editor/suggestions/emoji/index.ts";

export const richTextStarterKit = memoExtension(() =>
  StarterKit.configure({
    heading: {
      levels: [1, 2, 3],
      HTMLAttributes: {
        class: "tiptap-heading",
      },
    },
    link: false,
    codeBlock: false,
  }),
);

export const titleStarterKit = memoExtension(() =>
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
);

export const agentPromptStarterKit = memoExtension(() =>
  StarterKit.configure({
    heading: false,
    codeBlock: false,
    blockquote: false,
    horizontalRule: false,
    bold: false,
    link: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
  }),
);

export const richTextLink = memoExtension(() =>
  linkWithKeyboardShortcut.configure({
    enableClickSelection: true,
    openOnClick: false,
  }),
);

export const typography = memoExtension(() => Typography.configure({}));

export const sharedEmoji = memoExtension(() => Emoji.configure({ suggestion: emojiSuggestion }));

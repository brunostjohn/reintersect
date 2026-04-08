import type { Contexts } from "$lib/components/tiptap/context";
import type { TiptapProps } from "$lib/components/tiptap/Tiptap.svelte";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { EditorIdExtension } from "$lib/components/tiptap/editorIdExtension";
import { EditorNavExtension } from "$lib/components/tiptap/editorNavigation";
import { emojiSuggestion } from "$lib/components/tiptap/emoji";
import { ignoreCmdEnter } from "$lib/components/tiptap/ignoreCmdEnter";
import { ignoreEnter } from "$lib/components/tiptap/ignoreEnter";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
  contexts: Contexts;
};

export const getTitleExtensions = (config: ExtensionConfig) => {
  const {
    placeholder = "What is this post about?",
    editorId = "",
    onEscapeStart,
    onEscapeEnd,
    contexts,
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
    ignoreEnter,
    ignoreCmdEnter,
    EditorNavExtension.configure({
      onEscapeStart,
      onEscapeEnd,
    }),
  ];
};

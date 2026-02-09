import { StarterKit } from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import type { TiptapProps } from "../Tiptap.svelte";
import { Emoji } from "@tiptap/extension-emoji";
import { emojiSuggestion } from "../emoji";
import { EditorIdExtension } from "../editorIdExtension";
import { createLowlight, all } from "lowlight";
import { ignoreEnter } from "../ignoreEnter";
import { ignoreCmdEnter } from "../ignoreCmdEnter";
import type { Contexts } from "../context";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
  contexts: Contexts;
};

const lowlight = createLowlight(all);

export const getTitleExtensions = (config: ExtensionConfig) => {
  const { placeholder = "What is this post about?", editorId = "", contexts } = config;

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
  ];
};

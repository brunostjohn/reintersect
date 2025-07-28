import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Typography from "@tiptap/extension-typography";
import Underline from "@tiptap/extension-underline";
import Link from "../link";
import type { TiptapProps } from "../Tiptap.svelte";
import Emoji from "@tiptap/extension-emoji";
import { emojiSuggestion } from "../emoji";
import { EditorIdExtension } from "../editorIdExtension";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { createLowlight, all } from "lowlight";
import { ignoreEnter } from "../ignoreEnter";
import { ignoreCmdEnter } from "../ignoreCmdEnter";

type ExtensionConfig = TiptapProps & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
};

export const getTitleExtensions = (config: ExtensionConfig) => {
  const { placeholder = "What is this post about?", editorId = "" } = config;
  const lowlight = createLowlight(all);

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
    }),
    CodeBlockLowlight.configure({
      lowlight,
    }),
    Typography.configure({}),
    Underline.configure({}),
    Link,
    Emoji.configure({ suggestion: emojiSuggestion }),
    ignoreEnter,
    ignoreCmdEnter,
  ];
};

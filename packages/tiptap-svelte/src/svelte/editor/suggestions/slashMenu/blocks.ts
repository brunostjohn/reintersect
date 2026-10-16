import type { SlashMenuItem } from "./types";
import Code from "@lucide/svelte/icons/code";
import Heading1 from "@lucide/svelte/icons/heading-1";
import Heading2 from "@lucide/svelte/icons/heading-2";
import Heading3 from "@lucide/svelte/icons/heading-3";
import List from "@lucide/svelte/icons/list";
import ListOrdered from "@lucide/svelte/icons/list-ordered";
import Quote from "@lucide/svelte/icons/quote";
import SeparatorHorizontal from "@lucide/svelte/icons/separator-horizontal";
import { m } from "@reintersect/copy/messages";

export const blocks: SlashMenuItem[] = [
  {
    title: m.editor_heading_1(),
    description: m.editor_slash_heading_1_description(),
    alias: ["h1"],
    icon: Heading1,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 1 }).run(),
  },
  {
    title: m.editor_heading_2(),
    description: m.editor_slash_heading_2_description(),
    alias: ["h2"],
    icon: Heading2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 2 }).run(),
  },
  {
    title: m.editor_heading_3(),
    description: m.editor_slash_heading_3_description(),
    alias: ["h3"],
    icon: Heading3,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 3 }).run(),
  },
  {
    title: m.editor_slash_quote_title(),
    description: m.editor_slash_quote_description(),
    alias: ["quote", "blockquote"],
    icon: Quote,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setBlockquote().run(),
  },
  {
    title: m.editor_slash_list_title(),
    description: m.editor_slash_list_description(),
    alias: ["list", "ul"],
    icon: List,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: m.editor_slash_numbered_list_title(),
    description: m.editor_slash_numbered_list_description(),
    alias: ["numbered-list", "ol"],
    icon: ListOrdered,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: m.editor_slash_code_block_title(),
    description: m.editor_slash_code_block_description(),
    alias: ["code-block", "code"],
    icon: Code,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setCodeBlock().run(),
  },
  {
    title: m.editor_slash_separator_title(),
    description: m.editor_slash_separator_description(),
    alias: ["separator", "hr"],
    icon: SeparatorHorizontal,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

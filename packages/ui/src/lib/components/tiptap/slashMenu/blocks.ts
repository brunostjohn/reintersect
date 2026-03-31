import type { Editor, Range } from "@tiptap/core";
import type { Component } from "svelte";
import Code from "@lucide/svelte/icons/code";
import Heading1 from "@lucide/svelte/icons/heading-1";
import Heading2 from "@lucide/svelte/icons/heading-2";
import Heading3 from "@lucide/svelte/icons/heading-3";
import List from "@lucide/svelte/icons/list";
import ListOrdered from "@lucide/svelte/icons/list-ordered";
import Quote from "@lucide/svelte/icons/quote";
import SeparatorHorizontal from "@lucide/svelte/icons/separator-horizontal";

interface Block {
  title: string;
  description: string;
  alias: string[];
  icon: Component;
  command: (props: { editor: Editor; range: Range }) => void;
}

export const blocks: Block[] = [
  {
    title: "Heading 1",
    description: "The largest heading",
    alias: ["h1"],
    icon: Heading1,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 1 }).run(),
  },
  {
    title: "Heading 2",
    description: "The second largest heading",
    alias: ["h2"],
    icon: Heading2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 2 }).run(),
  },
  {
    title: "Heading 3",
    description: "The third largest heading",
    alias: ["h3"],
    icon: Heading3,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setNode("heading", { level: 3 }).run(),
  },
  {
    title: "Quote",
    description: "Block quote",
    alias: ["quote", "blockquote"],
    icon: Quote,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setBlockquote().run(),
  },
  {
    title: "List",
    description: "Bullet list",
    alias: ["list", "ul"],
    icon: List,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: "Numbered List",
    description: "Numbered list",
    alias: ["numbered-list", "ol"],
    icon: ListOrdered,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: "Code Block",
    description: "Code block",
    alias: ["code-block", "code"],
    icon: Code,
    command: ({ editor, range }) => editor.chain().focus().deleteRange(range).setCodeBlock().run(),
  },
  {
    title: "Separator",
    description: "Horizontal line",
    alias: ["separator", "hr"],
    icon: SeparatorHorizontal,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

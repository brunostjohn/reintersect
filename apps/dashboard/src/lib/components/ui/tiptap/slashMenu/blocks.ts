import { Heading1, Heading2, Heading3 } from "@reintersect/ui/icons";

import type { Editor, Range } from "@tiptap/core";
import type { Component } from "svelte";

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
];

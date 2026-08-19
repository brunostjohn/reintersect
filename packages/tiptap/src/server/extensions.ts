import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { mergeAttributes, Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Emoji, getDecisionDetailsExtensions, Provenance } from "#isomorphic/index.ts";
import { Mention } from "./mention";

export interface ServerExtensionOptions {
  type: TiptapContentType;
}

const File = Node.create({
  name: "file",
  group: "block",
  atom: true,

  addAttributes() {
    return {
      id: { default: null },
      title: { default: null },
      size: { default: null },
      type: { default: null },
    };
  },

  renderHTML({ HTMLAttributes }) {
    return ["a", mergeAttributes(HTMLAttributes), HTMLAttributes.title ?? "File"];
  },

  renderText({ node }) {
    return node.attrs.title ?? "File";
  },
});

const Image = Node.create({
  name: "image",
  group: "block",
  atom: true,

  addAttributes() {
    return {
      id: { default: null },
      src: { default: null },
      title: { default: null },
      alt: { default: null },
      width: { default: null },
      height: { default: null },
    };
  },

  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },
});

const PlaceholderNode = (name: string) =>
  Node.create({
    name,
    group: "block",
    atom: true,

    addAttributes() {
      return {
        id: { default: null },
        title: { default: null },
        type: { default: null },
      };
    },

    renderHTML({ HTMLAttributes }) {
      return ["div", mergeAttributes(HTMLAttributes)];
    },
  });

const getStarterKit = ({ type }: ServerExtensionOptions) =>
  StarterKit.configure({
    heading:
      type === "title"
        ? false
        : {
            levels: [1, 2, 3],
          },
    codeBlock: type === "title" ? false : undefined,
    blockquote: type === "title" ? false : undefined,
    horizontalRule: type === "title" ? false : undefined,
    bulletList: type === "title" ? false : undefined,
    orderedList: type === "title" ? false : undefined,
    listItem: type === "title" ? false : undefined,
    bold: type === "title" ? false : undefined,
    link: type === "title" ? false : undefined,
    italic: type === "title" ? false : undefined,
    strike: type === "title" ? false : undefined,
    code: type === "title" ? false : undefined,
  });

export const getServerExtensions = (options: ServerExtensionOptions): Extensions => {
  const extensions = [
    getStarterKit(options),
    Emoji.configure(),
    Mention,
    File,
    Image,
    PlaceholderNode("filePlaceholder"),
    PlaceholderNode("imagePlaceholder"),
  ];

  return options.type === "decisions"
    ? [...extensions, Provenance().baseMarkCreate(), ...getDecisionDetailsExtensions()]
    : extensions;
};

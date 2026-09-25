import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { mergeAttributes, Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import {
  Emoji,
  ExternalReference,
  getDecisionDetailsExtensions,
  Provenance,
} from "#isomorphic/index.ts";
import { CustomEmoji } from "./customEmoji";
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

const getStarterKit = ({ type }: ServerExtensionOptions) => {
  if (type === "title") {
    return StarterKit.configure({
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
      strike: false,
      code: false,
    });
  }

  if (type === "agentPrompt") {
    return StarterKit.configure({
      heading: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      bold: false,
      link: false,
      italic: false,
      strike: false,
      code: false,
    });
  }

  return StarterKit.configure({
    heading: {
      levels: [1, 2, 3],
    },
  });
};

export const getServerExtensions = (options: ServerExtensionOptions): Extensions => {
  const starterKit = getStarterKit(options);

  if (options.type === "agentPrompt") {
    return [
      starterKit,
      Emoji.configure(),
      CustomEmoji,
      Mention,
      ExternalReference().baseNodeCreate(),
    ];
  }

  const extensions = [
    starterKit,
    Emoji.configure(),
    CustomEmoji,
    Mention,
    ...(options.type === "title" ? [] : [ExternalReference().baseNodeCreate()]),
    File,
    Image,
    PlaceholderNode("filePlaceholder"),
    PlaceholderNode("imagePlaceholder"),
  ];

  return options.type === "decisions"
    ? [...extensions, Provenance().baseMarkCreate(), ...getDecisionDetailsExtensions()]
    : extensions;
};

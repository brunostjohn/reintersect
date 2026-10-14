import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { mergeAttributes, Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Either } from "effect";
import { agentBlockText } from "#isomorphic/agentBlock/attrs.ts";
import { Emoji } from "#isomorphic/emojiExtension.ts";
import {
  AGENT_BLOCK,
  AgentBlock,
  decodeQuoteAttrs,
  ExternalReference,
  getDecisionDetailsExtensions,
  getTableExtensions,
  Poll,
  Provenance,
  QUOTABLE_CONTENT_TYPES,
  Quote,
  quoteAttrsToHtml,
  quoteCaption,
  ReferenceBlock,
  Video,
  VideoMoment,
} from "#isomorphic/index.ts";
import { createServerNode } from "#lib/server/index.ts";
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

const MarkdownQuote = Quote().baseNodeCreate({
  renderHTML({ node }) {
    return [
      "blockquote",
      Either.match(decodeQuoteAttrs(node.attrs), {
        onLeft: (): Record<string, string> => ({ "data-quote": "" }),
        onRight: quoteAttrsToHtml,
      }),
      ["p", {}, quoteCaption(node.attrs)],
      ["div", { class: "rei-quote-body" }, 0],
    ];
  },
});

const MarkdownAgentBlock = AgentBlock().baseNodeCreate({
  renderHTML({ node }) {
    return [
      "div",
      { "data-type": AGENT_BLOCK, "data-kind": node.attrs.kind, "data-id": node.attrs.id },
      agentBlockText(node.attrs),
    ];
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
    ...(options.type === "posts" || options.type === "comments"
      ? [ReferenceBlock().baseNodeCreate(), Poll().baseNodeCreate(), ...getTableExtensions()]
      : []),
    ...(options.type === "messages" ? [ReferenceBlock().baseNodeCreate()] : []),
    ...(options.type === "comments" ? [MarkdownAgentBlock] : []),
    File,
    Image,
    PlaceholderNode("filePlaceholder"),
    PlaceholderNode("imagePlaceholder"),
    createServerNode(Video)(),
    PlaceholderNode("videoPlaceholder"),
    VideoMoment().baseNodeCreate(),
  ];

  if (options.type === "decisions") {
    return [...extensions, Provenance().baseMarkCreate(), ...getDecisionDetailsExtensions()];
  }

  return QUOTABLE_CONTENT_TYPES.has(options.type) ? [...extensions, MarkdownQuote] : extensions;
};

import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { mergeAttributes, Node } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { Array, Either, HashMap, Option, pipe, String } from "effect";
import { agentBlockText } from "#isomorphic/agentBlock/attrs.ts";
import { Emoji } from "#isomorphic/emojiExtension.ts";
import {
  AGENT_BLOCK,
  AgentBlock,
  decodeIntegrationBlockAttrs,
  decodeQuoteAttrs,
  ExternalReference,
  getDecisionDetailsExtensions,
  getTableExtensions,
  INTEGRATION_BLOCK,
  INTEGRATION_BLOCK_CONTENT_TYPES,
  IntegrationBlock,
  integrationBlockText,
  Poll,
  Provenance,
  QUOTABLE_CONTENT_TYPES,
  Quote,
  quoteAttrsToHtml,
  quoteCaption,
  ReferenceBlock,
  Video,
  VideoMoment,
  VOICE_MEMO,
  VoiceMemo,
  voiceMemoAttrsOption,
  voiceMemoPendingMarker,
  voiceMemoText,
} from "#isomorphic/index.ts";
import { createServerNode } from "#lib/server/index.ts";
import { CustomEmoji } from "./customEmoji";
import { Mention } from "./mention";

export interface ServerExtensionOptions {
  type: TiptapContentType;
  integrationBlocks?: HashMap.HashMap<string, string>;
  voiceMemos?: HashMap.HashMap<string, string>;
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

const resolvedBlockText =
  (integrationBlocks: HashMap.HashMap<string, string>) => (attrs: unknown) =>
    pipe(
      Either.getRight(decodeIntegrationBlockAttrs(attrs)),
      Option.flatMap(({ blockId }) => HashMap.get(integrationBlocks, blockId)),
      Option.getOrElse(() => integrationBlockText(attrs)),
    );

const MarkdownIntegrationBlock = (integrationBlocks: HashMap.HashMap<string, string>) => {
  const textOf = resolvedBlockText(integrationBlocks);

  return IntegrationBlock().baseNodeCreate({
    renderHTML({ node }) {
      return [
        "div",
        { "data-type": INTEGRATION_BLOCK, "data-block-id": node.attrs.blockId },
        ...pipe(
          String.split(textOf(node.attrs), "\n"),
          Array.filter(String.isNonEmpty),
          Array.map((line) => ["p", {}, line]),
        ),
      ];
    },
    renderText({ node }) {
      return textOf(node.attrs);
    },
  });
};

const resolvedVoiceMemoText =
  (voiceMemos: HashMap.HashMap<string, string> | undefined) => (attrs: unknown) =>
    Option.match(voiceMemoAttrsOption(attrs), {
      onNone: () => "",
      onSome: (memo) =>
        Option.match(Option.fromNullable(voiceMemos), {
          onNone: () => voiceMemoText(memo),
          onSome: (resolved) =>
            Option.getOrElse(HashMap.get(resolved, memo.id), () => voiceMemoPendingMarker(memo)),
        }),
    });

const MarkdownVoiceMemo = (voiceMemos: HashMap.HashMap<string, string> | undefined) => {
  const textOf = resolvedVoiceMemoText(voiceMemos);

  return VoiceMemo().baseNodeCreate({
    renderHTML({ node }) {
      return [
        "div",
        { "data-type": VOICE_MEMO, "data-id": node.attrs.id },
        ...pipe(
          String.split(textOf(node.attrs), "\n"),
          Array.filter(String.isNonEmpty),
          Array.map((line) => ["p", {}, line]),
        ),
      ];
    },
    renderText({ node }) {
      return textOf(node.attrs);
    },
  });
};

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
    ...(INTEGRATION_BLOCK_CONTENT_TYPES.has(options.type)
      ? [MarkdownIntegrationBlock(options.integrationBlocks ?? HashMap.empty())]
      : []),
    File,
    Image,
    PlaceholderNode("filePlaceholder"),
    PlaceholderNode("imagePlaceholder"),
    createServerNode(Video)(),
    PlaceholderNode("videoPlaceholder"),
    VideoMoment().baseNodeCreate(),
    MarkdownVoiceMemo(options.voiceMemos),
  ];

  if (options.type === "decisions") {
    return [...extensions, Provenance().baseMarkCreate(), ...getDecisionDetailsExtensions()];
  }

  return QUOTABLE_CONTENT_TYPES.has(options.type) ? [...extensions, MarkdownQuote] : extensions;
};

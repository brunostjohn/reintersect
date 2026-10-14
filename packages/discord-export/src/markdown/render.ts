import type { JSONContent, JSONMark } from "@reintersect/chat-import";
import type { BlockNode, InlineNode, InlineStyle, RenderScope } from "./types.ts";
import {
  atLabel,
  blockquoteNode,
  circleMentionNodes,
  codeBlockNode,
  customEmojiNodes,
  inlineToParagraphs,
  linkMark,
  linkNodes,
  listNodes,
  markOf,
  personMentionNodes,
  textNodes,
} from "@reintersect/chat-import/tiptap";
import { headingNode } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option } from "effect";
import { formatTimestamp } from "./timestamps.ts";

export const DISCORD_SPOILER_TEXT = "(spoiler)";

const STYLE_MARKS: Readonly<Record<Exclude<InlineStyle, "spoiler">, JSONMark>> = {
  bold: markOf("bold"),
  italic: markOf("italic"),
  strike: markOf("strike"),
  underline: { type: "underline" },
};

const withMarks = (scope: RenderScope, marks: ReadonlyArray<JSONMark>): RenderScope => ({
  ...scope,
  marks: [...scope.marks, ...marks],
});

const renderInline = (node: InlineNode, scope: RenderScope): ReadonlyArray<JSONContent> =>
  Match.value(node).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ text }) => textNodes(text, scope.marks),
      code: ({ text }) => textNodes(text, [...scope.marks, markOf("code")]),
      styled: ({ style, children }) =>
        style === "spoiler"
          ? textNodes(DISCORD_SPOILER_TEXT, scope.marks)
          : renderInlines(children, withMarks(scope, [STYLE_MARKS[style]])),
      link: ({ href, children }) =>
        Option.match(linkMark(href), {
          onNone: () => renderInlines(children, scope),
          onSome: (mark) =>
            Array.match(renderInlines(children, withMarks(scope, [mark])), {
              onEmpty: () => linkNodes({ href, marks: scope.marks }),
              onNonEmpty: (nodes) => nodes,
            }),
        }),
      url: ({ href }) => linkNodes({ href, marks: scope.marks }),
      user: ({ id }) =>
        personMentionNodes({ sourceId: id, scope, label: scope.mentionLabels.get(id) }),
      role: ({ id }) => textNodes(atLabel(scope.context.roles.get(id) ?? "role"), scope.marks),
      channel: ({ id }) => circleMentionNodes({ sourceId: id, scope }),
      emoji: ({ name }) =>
        Option.getOrElse(customEmojiNodes(name, scope.context), () =>
          textNodes(`:${name}:`, scope.marks),
        ),
      timestamp: ({ ms, style }) => textNodes(formatTimestamp(ms, style), scope.marks),
      command: ({ name }) => textNodes(`/${name}`, scope.marks),
    }),
  );

export const renderInlines = (
  nodes: ReadonlyArray<InlineNode>,
  scope: RenderScope,
): ReadonlyArray<JSONContent> => Array.flatMap(nodes, (node) => renderInline(node, scope));

const languageCodeBlock = (text: string, language: string | null): JSONContent =>
  language === null ? codeBlockNode(text) : { ...codeBlockNode(text), attrs: { language } };

const renderBlock = (block: BlockNode, scope: RenderScope): ReadonlyArray<JSONContent> =>
  Match.value(block).pipe(
    Match.discriminatorsExhaustive("type")({
      paragraph: ({ content }) => inlineToParagraphs(renderInlines(content, scope)),
      heading: ({ level, content }) =>
        Array.match(renderInlines(content, scope), {
          onEmpty: () => [],
          onNonEmpty: (inline) => [headingNode(level, inline)],
        }),
      codeBlock: ({ text, language }) => [languageCodeBlock(text, language)],
      quote: ({ blocks }) => Option.toArray(blockquoteNode(renderBlocks(blocks, scope))),
      list: ({ items }) =>
        listNodes(
          Array.map(items, (item) => ({
            ordered: item.ordered,
            indent: item.indent,
            content: renderInlines(item.content, scope),
          })),
        ),
    }),
  );

export const renderBlocks = (
  blocks: ReadonlyArray<BlockNode>,
  scope: RenderScope,
): ReadonlyArray<JSONContent> => Array.flatMap(blocks, (block) => renderBlock(block, scope));

import type { RichTextElement, RichTextInline, SlackMessageBlock } from "#schema";
import type { JSONContent } from "#types";
import type { EntityScope } from "./entities.ts";
import { paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, pipe } from "effect";
import { emojiNodes } from "./emojiNodes.ts";
import { channelNodes, linkNodes, personNodes, usergroupNodes } from "./entities.ts";
import {
  blockquoteNode,
  codeBlockNode,
  groupConsecutive,
  inlineToParagraphs,
  markOf,
  nodesPlainText,
  textNodes,
} from "./nodes.ts";

interface RichTextStyle {
  readonly bold?: boolean | null;
  readonly italic?: boolean | null;
  readonly strike?: boolean | null;
  readonly code?: boolean | null;
}

type ListElement = Extract<RichTextElement, { type: "rich_text_list" }>;

interface ListItemInput {
  readonly ordered: boolean;
  readonly indent: number;
  readonly content: ReadonlyArray<JSONContent>;
}

interface ListEntry extends ListItemInput {
  readonly children: ReadonlyArray<ListItemInput>;
}

const STYLE_MARKS = ["bold", "italic", "strike", "code"] as const;

const styleMarks = (style: RichTextStyle | null | undefined) =>
  Array.filterMap(STYLE_MARKS, (type) =>
    Option.map(
      Option.liftPredicate(style?.[type], (enabled) => enabled === true),
      () => markOf(type),
    ),
  );

const scoped = (scope: EntityScope, style: RichTextStyle | null | undefined) => ({
  ...scope,
  marks: [...scope.marks, ...styleMarks(style)],
});

const dateText = (timestamp: number, fallback: string | null | undefined) =>
  fallback ?? new Date(timestamp * 1000).toISOString().slice(0, 10);

const inlineNodes = (element: RichTextInline, scope: EntityScope): ReadonlyArray<JSONContent> =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      text: ({ text, style }) => textNodes(text, scoped(scope, style).marks),
      link: ({ url, text, style }) => linkNodes(url, scoped(scope, style), text || undefined),
      user: ({ user_id, style }) => personNodes(user_id, scoped(scope, style)),
      channel: ({ channel_id, style }) => channelNodes(channel_id, scoped(scope, style)),
      emoji: ({ name, skin_tone }) =>
        emojiNodes({ shortcode: name, skinTone: skin_tone ?? undefined, scope }),
      usergroup: ({ usergroup_id, style }) => usergroupNodes(usergroup_id, scoped(scope, style)),
      broadcast: ({ range, style }) => textNodes(`@${range}`, scoped(scope, style).marks),
      date: ({ timestamp, fallback }) => textNodes(dateText(timestamp, fallback), scope.marks),
      unsupported: () => [],
    }),
  );

const inlineList = (elements: ReadonlyArray<RichTextInline>, scope: EntityScope) =>
  Array.flatMap(elements, (element) => inlineNodes(element, scope));

const levelEntries = (items: ReadonlyArray<ListItemInput>): ReadonlyArray<ListEntry> =>
  Array.match(items, {
    onEmpty: () => [],
    onNonEmpty: ([head, ...tail]) => {
      const [children, rest] = Array.span(tail, (item) => item.indent > head.indent);

      return [{ ...head, children }, ...levelEntries(rest)];
    },
  });

const listNodes = (items: ReadonlyArray<ListItemInput>): ReadonlyArray<JSONContent> =>
  Array.map(
    groupConsecutive(levelEntries(items), (left, right) => left.ordered === right.ordered),
    (group) => ({
      type: Array.headNonEmpty(group).ordered ? "orderedList" : "bulletList",
      content: Array.map(group, (entry) => ({
        type: "listItem",
        content: [
          ...Array.match(inlineToParagraphs(entry.content), {
            onEmpty: () => [paragraphNode()],
            onNonEmpty: Array.fromIterable,
          }),
          ...listNodes(entry.children),
        ],
      })),
    }),
  );

const listItems = (lists: ReadonlyArray<ListElement>, scope: EntityScope) =>
  Array.flatMap(lists, (list) =>
    Array.map(list.elements, (section) => ({
      ordered: list.style === "ordered",
      indent: list.indent ?? 0,
      content: inlineList(section.elements, scope),
    })),
  );

const elementNodes = (element: RichTextElement, scope: EntityScope): ReadonlyArray<JSONContent> =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      rich_text_section: ({ elements }) => inlineToParagraphs(inlineList(elements, scope)),
      rich_text_list: (list) => listNodes(listItems([list], scope)),
      rich_text_preformatted: ({ elements }) => [
        codeBlockNode(nodesPlainText(inlineList(elements, { ...scope, marks: [] }))),
      ],
      rich_text_quote: ({ elements }) =>
        Option.toArray(blockquoteNode(inlineToParagraphs(inlineList(elements, scope)))),
      unsupported: () => [],
    }),
  );

const isList = (element: RichTextElement): element is ListElement =>
  element.type === "rich_text_list";

const richTextElements = (blocks: ReadonlyArray<SlackMessageBlock>) =>
  Array.flatMap(blocks, (block) => (block.type === "rich_text" ? block.elements : []));

const inlineElements = (element: RichTextElement): ReadonlyArray<RichTextInline> =>
  Match.value(element).pipe(
    Match.discriminatorsExhaustive("type")({
      rich_text_section: ({ elements }) => elements,
      rich_text_list: ({ elements }) => Array.flatMap(elements, (section) => section.elements),
      rich_text_preformatted: ({ elements }) => elements,
      rich_text_quote: ({ elements }) => elements,
      unsupported: () => [],
    }),
  );

export const hasUnsupportedRichText = (blocks: ReadonlyArray<SlackMessageBlock>) =>
  Array.some(
    richTextElements(blocks),
    (element) =>
      element.type === "unsupported" ||
      Array.some(inlineElements(element), (inline) => inline.type === "unsupported"),
  );

export const richTextToBlocks = (blocks: ReadonlyArray<SlackMessageBlock>, scope: EntityScope) => {
  const elements = richTextElements(blocks);

  return pipe(
    groupConsecutive(elements, (left, right) => isList(left) && isList(right)),
    Array.flatMap((group) =>
      Array.every(group, isList)
        ? listNodes(listItems(group, scope))
        : Array.flatMap(group, (element) => elementNodes(element, scope)),
    ),
  );
};

import type { JSONContent, JSONMark } from "@reintersect/chat-import";
import type { EntityScope } from "./entities.ts";
import {
  blockquoteNode,
  codeBlockNode,
  groupConsecutive,
  inlineToParagraphs,
  markOf,
  textNodes,
  unescapeHtmlEntities,
} from "@reintersect/chat-import/tiptap";
import { Array, Match, Option, pipe } from "effect";
import { emojiNodes } from "./emojiNodes.ts";
import { resolveEntity } from "./entities.ts";

const INLINE_TOKEN =
  /<([^<>\n]+)>|`([^`\n]+)`|:([a-z0-9_+'-]+(?:::skin-tone-[2-6])?):|(?<![\p{L}\p{N}_*~`])([*_~])(?![\s*_~])([^\n]*?[^\s])\4(?![\p{L}\p{N}_])/gu;

const EMPHASIS_MARKS: Readonly<Record<string, "bold" | "italic" | "strike">> = {
  "*": "bold",
  _: "italic",
  "~": "strike",
};

const QUOTE_REST = /^(?:&gt;|>){3} ?/;

type LineKind = "paragraph" | "quote" | "bullet" | "ordered";

interface ClassifiedLine {
  readonly kind: LineKind;
  readonly text: string;
}

const LINE_PREFIXES: ReadonlyArray<readonly [LineKind, RegExp]> = [
  ["quote", /^(?:&gt;|>) ?/],
  ["bullet", /^\s*[•◦▪-] +/],
  ["ordered", /^\s*\d+[.)] +/],
];

const plainNodes = (text: string, marks: ReadonlyArray<JSONMark>) =>
  textNodes(unescapeHtmlEntities(text), marks);

const tokenNodes = (match: RegExpExecArray | RegExpMatchArray, scope: EntityScope) => {
  const [raw, entity, code, emoji, marker, emphasized] = match;

  if (entity !== undefined) return resolveEntity(entity, scope);
  if (code !== undefined) return plainNodes(code, [...scope.marks, markOf("code")]);
  if (emoji !== undefined) return emojiNodes({ shortcode: emoji, scope });
  if (marker !== undefined && emphasized !== undefined) {
    const mark = markOf(EMPHASIS_MARKS[marker] ?? "strike");

    return parseInline(emphasized, { ...scope, marks: [...scope.marks, mark] });
  }

  return plainNodes(raw, scope.marks);
};

export const parseInline = (text: string, scope: EntityScope): ReadonlyArray<JSONContent> => {
  const matches = Array.fromIterable(text.matchAll(INLINE_TOKEN));
  const empty: ReadonlyArray<JSONContent> = [];

  const { cursor, nodes } = Array.reduce(matches, { cursor: 0, nodes: empty }, (acc, match) => ({
    cursor: (match.index ?? 0) + match[0].length,
    nodes: [
      ...acc.nodes,
      ...plainNodes(text.slice(acc.cursor, match.index), scope.marks),
      ...tokenNodes(match, scope),
    ],
  }));

  return [...nodes, ...plainNodes(text.slice(cursor), scope.marks)];
};

const classifyLine = (line: string) =>
  Option.match(
    Array.findFirst(LINE_PREFIXES, ([, prefix]) => prefix.test(line)),
    {
      onNone: (): ClassifiedLine => ({ kind: "paragraph", text: line }),
      onSome: ([kind, prefix]): ClassifiedLine => ({ kind, text: line.replace(prefix, "") }),
    },
  );

const listNode = (
  type: "bulletList" | "orderedList",
  items: ReadonlyArray<string>,
  scope: EntityScope,
) => ({
  type,
  content: Array.map(items, (item) => ({
    type: "listItem",
    content: Array.match(inlineToParagraphs(parseInline(item, scope)), {
      onEmpty: () => [{ type: "paragraph" }],
      onNonEmpty: (paragraphs) => Array.fromIterable(paragraphs),
    }),
  })),
});

const lineGroupNodes = (
  group: Array.NonEmptyReadonlyArray<ClassifiedLine>,
  scope: EntityScope,
): ReadonlyArray<JSONContent> => {
  const texts = Array.map(group, (line) => line.text);
  const paragraphs = () => inlineToParagraphs(parseInline(texts.join("\n"), scope));

  return Match.value(Array.headNonEmpty(group).kind).pipe(
    Match.when("quote", () => Option.toArray(blockquoteNode(paragraphs()))),
    Match.when("bullet", () => [listNode("bulletList", texts, scope)]),
    Match.when("ordered", () => [listNode("orderedList", texts, scope)]),
    Match.orElse(paragraphs),
  );
};

const textSegmentNodes = (segment: string, scope: EntityScope) => {
  const lines = segment.split("\n");
  const [plainLines, quotedLines] = Array.span(lines, (line) => !QUOTE_REST.test(line));
  const classified = Array.map(plainLines, classifyLine);

  const quoted = pipe(
    Option.liftPredicate(quotedLines, Array.isNonEmptyReadonlyArray),
    Option.flatMap((quotedRest) =>
      blockquoteNode(
        inlineToParagraphs(
          parseInline(
            [quotedRest[0].replace(QUOTE_REST, ""), ...quotedRest.slice(1)].join("\n"),
            scope,
          ),
        ),
      ),
    ),
  );

  return [
    ...Array.flatMap(
      groupConsecutive(classified, (left, right) => left.kind === right.kind),
      (group) => lineGroupNodes(group, scope),
    ),
    ...Option.toArray(quoted),
  ];
};

const fenceSegments = (text: string) => {
  const parts = text.split("```");

  return parts.length % 2 === 0
    ? [...parts.slice(0, -2), `${parts.at(-2) ?? ""}\`\`\`${parts.at(-1) ?? ""}`]
    : parts;
};

const codeText = (segment: string) =>
  unescapeHtmlEntities(segment.replace(/^\n/, "").replace(/\n$/, ""));

export const mrkdwnToBlocks = (text: string, scope: EntityScope) =>
  Array.flatMap(fenceSegments(text), (segment, index) =>
    index % 2 === 1 ? [codeBlockNode(codeText(segment))] : textSegmentNodes(segment, scope),
  );

import type { BlockNode, ListLine } from "./types.ts";
import { groupConsecutive } from "@reintersect/chat-import/tiptap";
import { Array, Match, Option, pipe } from "effect";
import { parseInline } from "./inline.ts";

const FENCE = "```";

const CODE_LANGUAGE = /^([A-Za-z0-9_+\-.#]+)\n(?=[\s\S]*\S)/;

const QUOTE_REST = /^ *>>> (.*)$/;

const HEADING_LEVELS = [1, 2, 3] as const;

type Line =
  | { readonly kind: "paragraph" | "quote" | "subtext"; readonly text: string }
  | { readonly kind: "heading"; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly kind: "list"; readonly item: ListLine };

type LineRule = (line: string, quotes: boolean) => Option.Option<Line>;

const LINE_RULES: ReadonlyArray<LineRule> = [
  (line, quotes) =>
    pipe(
      Option.fromNullable(/^ *>(?!>>) +(.*)$/.exec(line)),
      Option.filter(() => quotes),
      Option.map(([, text]): Line => ({ kind: "quote", text })),
    ),
  (line) =>
    pipe(
      Option.fromNullable(/^ *(#{1,3}) +(\S.*)$/.exec(line)),
      Option.flatMap(([, hashes, text]) =>
        Option.map(
          Array.get(HEADING_LEVELS, hashes.length - 1),
          (level): Line => ({ kind: "heading", level, text }),
        ),
      ),
    ),
  (line) =>
    Option.map(
      Option.fromNullable(/^ *-# +(\S.*)$/.exec(line)),
      ([, text]): Line => ({ kind: "subtext", text }),
    ),
  (line) =>
    Option.map(
      Option.fromNullable(/^( *)([-*]|\d+\.) +(\S.*)$/.exec(line)),
      ([, indent, marker, text]): Line => ({
        kind: "list",
        item: { ordered: /^\d/.test(marker), indent: indent.length, content: parseInline(text) },
      }),
    ),
];

const classifyLine = (line: string, quotes: boolean) =>
  Option.getOrElse(
    Array.findFirst(LINE_RULES, (rule) => rule(line, quotes)),
    (): Line => ({ kind: "paragraph", text: line }),
  );

const isGrouped = (left: Line, right: Line) =>
  left.kind === right.kind && left.kind !== "heading" && left.kind !== "subtext";

const groupBlock = (group: Array.NonEmptyReadonlyArray<Line>): BlockNode =>
  Match.value(Array.headNonEmpty(group)).pipe(
    Match.when({ kind: "list" }, () => ({
      type: "list" as const,
      items: Array.filterMap(group, (line) =>
        line.kind === "list" ? Option.some(line.item) : Option.none(),
      ),
    })),
    Match.when({ kind: "heading" }, (heading) => ({
      type: "heading" as const,
      level: heading.level,
      content: parseInline(heading.text),
    })),
    Match.orElse((head) => {
      const text = Array.filterMap(group, (line) =>
        line.kind === "list" ? Option.none() : Option.some(line.text),
      ).join("\n");

      return head.kind === "quote"
        ? { type: "quote" as const, blocks: textBlocks(text, false) }
        : { type: "paragraph" as const, content: parseInline(text) };
    }),
  );

const textBlocks = (segment: string, quotes: boolean): ReadonlyArray<BlockNode> => {
  const lines = segment.split("\n");
  const [plainLines, quotedLines] = quotes
    ? Array.span(lines, (line) => !QUOTE_REST.test(line))
    : [lines, []];

  const quoted = Option.map(
    Array.head(quotedLines),
    (first): BlockNode => ({
      type: "quote",
      blocks: textBlocks(
        [first.replace(QUOTE_REST, "$1"), ...quotedLines.slice(1)].join("\n"),
        false,
      ),
    }),
  );

  return [
    ...Array.map(
      groupConsecutive(
        Array.map(plainLines, (line) => classifyLine(line, quotes)),
        isGrouped,
      ),
      groupBlock,
    ),
    ...Option.toArray(quoted),
  ];
};

const codeBlock = (segment: string): ReadonlyArray<BlockNode> => {
  const language = Option.fromNullable(CODE_LANGUAGE.exec(segment));
  const body = Option.match(language, {
    onNone: () => segment,
    onSome: ([prefix]) => segment.slice(prefix.length),
  });
  const text = body.replace(/^\n+/, "").replace(/\n+$/, "");

  if (text.trim().length === 0) return [];

  return [
    {
      type: "codeBlock",
      language: Option.getOrNull(Option.map(language, ([, name]) => name)),
      text,
    },
  ];
};

const fenceSegments = (text: string) => {
  const parts = text.split(FENCE);

  return parts.length % 2 === 0
    ? [...parts.slice(0, -2), `${parts.at(-2) ?? ""}${FENCE}${parts.at(-1) ?? ""}`]
    : parts;
};

export const parseBlocks = (markdown: string) =>
  Array.flatMap(fenceSegments(markdown.replace(/\r\n?/g, "\n")), (segment, index) =>
    index % 2 === 1 ? codeBlock(segment) : textBlocks(segment, true),
  );

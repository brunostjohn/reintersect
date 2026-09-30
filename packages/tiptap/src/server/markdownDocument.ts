import type { JSONContent } from "@tiptap/core";
import type { Token, Tokens } from "marked";
import { getSchema } from "@tiptap/core";
import { Array, Effect, Match, Number, Option, pipe, String } from "effect";
import { Marked } from "marked";
import removeMarkdown from "remove-markdown";
import { MarkdownDocumentError } from "#errors/markdownDocument.ts";
import {
  documentNode,
  getContentStatus,
  htmlToPlainText,
  isSafeLinkHref,
  paragraphNode,
  tableLimitIssues,
  textDocument,
  textNode,
} from "#isomorphic/index.ts";
import { getServerExtensions } from "./extensions";
import { isMarkdownTooComplex } from "./markdownComplexity";

type JSONMark = NonNullable<JSONContent["marks"]>[number];
type MarkdownDocumentType = "posts" | "comments";

export const MAX_MARKDOWN_CHARS = 40_000;

const TITLE_MAX_LENGTH = 120;
const TITLE_ELLIPSIS = "…";
const HARD_BREAK: JSONContent = { type: "hardBreak" };
const HTML_LINE_BREAK = /^<br\s*\/?>$/i;
const LEADING_LINE_MARKERS = /^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)+/;
const HTML_BLOCK_BOUNDARY = /<\/?(?:p|div|h[1-6]|li|tr|blockquote|br|hr)\b[^>]*>/gi;
const HTML_HIDDEN_CONTENT =
  /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

const lexer = new Marked({ gfm: true, breaks: true });

const DOCUMENT_SCHEMAS = {
  posts: getSchema(getServerExtensions({ type: "posts" })),
  comments: getSchema(getServerExtensions({ type: "comments" })),
};

const textNodes = (text: string, marks: ReadonlyArray<JSONMark>) =>
  text.length === 0
    ? []
    : [textNode(text, Array.isNonEmptyReadonlyArray(marks) ? marks : undefined)];

const withMark = (marks: ReadonlyArray<JSONMark>, mark: JSONMark) =>
  Array.some(marks, (existing) => existing.type === mark.type) ? marks : [...marks, mark];

const linkMarks = (marks: ReadonlyArray<JSONMark>, href: string) =>
  isSafeLinkHref(href) ? withMark(marks, { type: "link", attrs: { href: href.trim() } }) : marks;

const inlineNodes = (tokens: ReadonlyArray<Token>, marks: ReadonlyArray<JSONMark>): JSONContent[] =>
  Array.flatMap(tokens, (token) => inlineNode(token, marks));

const inlineNode = (token: Token, marks: ReadonlyArray<JSONMark>): JSONContent[] =>
  Match.value(token).pipe(
    Match.when({ type: "checkbox" }, () => []),
    Match.when({ type: "strong" }, ({ tokens }) =>
      inlineNodes(tokens ?? [], withMark(marks, { type: "bold" })),
    ),
    Match.when({ type: "em" }, ({ tokens }) =>
      inlineNodes(tokens ?? [], withMark(marks, { type: "italic" })),
    ),
    Match.when({ type: "del" }, ({ tokens }) =>
      inlineNodes(tokens ?? [], withMark(marks, { type: "strike" })),
    ),
    Match.when({ type: "codespan" }, ({ text }) => textNodes(text, [{ type: "code" }])),
    Match.when({ type: "link" }, ({ tokens, href }) =>
      inlineNodes(tokens ?? [], linkMarks(marks, href)),
    ),
    Match.when({ type: "image" }, ({ text, href }) =>
      textNodes(text || href, linkMarks(marks, href)),
    ),
    Match.when({ type: "br" }, () => [HARD_BREAK]),
    Match.when({ type: "html", text: (text: string) => HTML_LINE_BREAK.test(text.trim()) }, () => [
      HARD_BREAK,
    ]),
    Match.when({ type: "html" }, ({ text }) => textNodes(htmlToPlainText(text), marks)),
    Match.when({ type: "text" }, ({ tokens, text }) =>
      tokens ? inlineNodes(tokens, marks) : textNodes(text, marks),
    ),
    Match.when({ type: "escape" }, ({ text }) => textNodes(text, marks)),
    Match.orElse(({ raw }) => textNodes(raw, marks)),
  );

const codeBlockNode = (text: string, language: string | null): JSONContent => ({
  type: "codeBlock",
  attrs: { language },
  content: textNodes(text, []),
});

interface TableRowNodeOptions {
  readonly cellType: "tableHeader" | "tableCell";
  readonly cells: ReadonlyArray<Tokens.TableCell>;
}

const tableRowNode = ({ cellType, cells }: TableRowNodeOptions): JSONContent => ({
  type: "tableRow",
  content: Array.map(cells, ({ tokens, align }) => ({
    type: cellType,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align },
    content: [paragraphNode(inlineNodes(tokens, []))],
  })),
});

const tableBlockNodes = ({ header, rows, raw }: Pick<Tokens.Table, "header" | "rows" | "raw">) => {
  const table: JSONContent = {
    type: "table",
    content: [
      tableRowNode({ cellType: "tableHeader", cells: header }),
      ...Array.map(rows, (cells) => tableRowNode({ cellType: "tableCell", cells })),
    ],
  };

  return Array.isEmptyReadonlyArray(tableLimitIssues(table))
    ? [table]
    : [codeBlockNode(raw.trim(), null)];
};

const htmlBlockNodes = (html: string) => {
  const lines = pipe(
    htmlToPlainText(html.replace(HTML_HIDDEN_CONTENT, "").replace(HTML_BLOCK_BOUNDARY, "\n")),
    String.split("\n"),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
  );

  return Array.isNonEmptyArray(lines)
    ? [
        paragraphNode(
          Array.intersperse(
            Array.map(lines, (line) => textNode(line)),
            HARD_BREAK,
          ),
        ),
      ]
    : [];
};

const taskMarker = (item: Tokens.ListItem) => {
  if (!item.task) return [];

  return [textNode(item.checked ? "[x] " : "[ ] ")];
};

const listItemNode = (item: Tokens.ListItem): JSONContent => {
  const blocks = blockNodes(item.tokens);
  const [first] = blocks;
  const leadsWithParagraph = first?.type === "paragraph";
  const leading = leadsWithParagraph ? (first.content ?? []) : [];

  return {
    type: "listItem",
    content: [
      paragraphNode([...taskMarker(item), ...leading]),
      ...(leadsWithParagraph ? blocks.slice(1) : blocks),
    ],
  };
};

const listNode = (list: Pick<Tokens.List, "ordered" | "start" | "items">): JSONContent => {
  const content = Array.map(list.items, listItemNode);

  if (!list.ordered) return { type: "bulletList", content };
  if (list.start === "" || list.start === 1) return { type: "orderedList", content };

  return { type: "orderedList", attrs: { start: list.start }, content };
};

const blockNodes = (tokens: ReadonlyArray<Token>): JSONContent[] =>
  Array.flatMap(tokens, blockNode);

const blockNode = (token: Token): JSONContent[] =>
  Match.value(token).pipe(
    Match.when({ type: Match.is("space", "def", "checkbox") }, () => []),
    Match.when({ type: "heading" }, ({ depth, tokens }) => [
      {
        type: "heading",
        attrs: { level: Number.clamp(depth, { minimum: 1, maximum: 3 }) },
        content: inlineNodes(tokens ?? [], []),
      },
    ]),
    Match.when({ type: "paragraph" }, ({ tokens }) => [
      paragraphNode(inlineNodes(tokens ?? [], [])),
    ]),
    Match.when({ type: "text" }, (text) => [paragraphNode(inlineNode(text, []))]),
    Match.when({ type: "blockquote" }, ({ tokens }) => {
      const content = blockNodes(tokens ?? []);

      return Array.isNonEmptyArray(content) ? [{ type: "blockquote", content }] : [];
    }),
    Match.when({ type: "list" }, ({ ordered, start, items }) => [
      listNode({ ordered, start, items }),
    ]),
    Match.when({ type: "code" }, ({ text, lang }) => [
      codeBlockNode(text, lang?.trim().split(/\s+/)[0] || null),
    ]),
    Match.when({ type: "hr" }, () => [{ type: "horizontalRule" }]),
    Match.when({ type: "table" }, ({ header, rows, raw }) =>
      tableBlockNodes({ header, rows, raw }),
    ),
    Match.when({ type: "html" }, ({ text }) => htmlBlockNodes(text)),
    Match.orElse(({ raw }) =>
      String.isNonEmpty(raw.trim()) ? [paragraphNode(textNodes(raw.trim(), []))] : [],
    ),
  );

export const markdownToDocument = Effect.fn("markdownToDocument")(function* (options: {
  readonly markdown: string;
  readonly type: MarkdownDocumentType;
}) {
  if (options.markdown.length > MAX_MARKDOWN_CHARS) {
    return yield* new MarkdownDocumentError({ reason: "too-long" });
  }

  if (isMarkdownTooComplex(options.markdown)) {
    return yield* new MarkdownDocumentError({ reason: "too-complex" });
  }

  const document = yield* Effect.try({
    try: () => documentNode(blockNodes(lexer.lexer(options.markdown))),
    catch: () => new MarkdownDocumentError({ reason: "invalid-document" }),
  });

  if (getContentStatus(document).isEmpty) {
    return yield* new MarkdownDocumentError({ reason: "empty" });
  }

  yield* Effect.try({
    try: () => DOCUMENT_SCHEMAS[options.type].nodeFromJSON(document).check(),
    catch: () => new MarkdownDocumentError({ reason: "invalid-document" }),
  });

  return document;
});

export const plainTitleDocument = (text: string) => {
  const characters = Array.fromIterable(text.replace(/\s+/g, " ").trim());

  if (!Array.isNonEmptyArray(characters)) return documentNode([paragraphNode()]);
  if (characters.length <= TITLE_MAX_LENGTH) return textDocument(characters.join(""));

  const head = characters.slice(0, TITLE_MAX_LENGTH - TITLE_ELLIPSIS.length).join("");
  const boundary = head.lastIndexOf(" ");
  const cut = boundary > 0 ? head.slice(0, boundary) : head;

  return textDocument(`${cut.trimEnd()}${TITLE_ELLIPSIS}`);
};

export const firstLineTitle = (markdown: string) =>
  pipe(
    String.split(markdown, "\n"),
    Array.map((line) => removeMarkdown(line.replace(LEADING_LINE_MARKERS, "")).trim()),
    Array.findFirst(String.isNonEmpty),
    Option.getOrElse(() => ""),
  );

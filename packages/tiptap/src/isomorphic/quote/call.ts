import type { JSONContent } from "@tiptap/core";
import { Array, Either, Option, pipe } from "effect";
import { TEXT_ANCHOR_EXACT_MAX_LENGTH } from "#isomorphic/anchor/index.ts";
import { paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { decodeQuoteAttrs, isQuoteNode, type QuoteCallSource, quoteNode } from "./attrs";

export const CALL_QUOTE_NAME_SEPARATOR = ": ";

const BOLD_MARK_TYPE = "bold";

export interface CallQuoteTurn {
  readonly name: string;
  readonly text: string;
}

interface CallQuoteNodeOptions {
  readonly source: QuoteCallSource;
  readonly turns: Array.NonEmptyReadonlyArray<CallQuoteTurn>;
}

const turnParagraph = ({ name, text }: CallQuoteTurn) =>
  paragraphNode([
    textNode(name, [{ type: BOLD_MARK_TYPE }]),
    textNode(`${CALL_QUOTE_NAME_SEPARATOR}${text}`),
  ]);

export const makeCallQuoteNode = ({ source, turns }: CallQuoteNodeOptions) =>
  quoteNode({
    source,
    anchor: {
      exact: pipe(
        Array.map(turns, ({ text }) => text),
        Array.join(" "),
        (joined) => joined.slice(0, TEXT_ANCHOR_EXACT_MAX_LENGTH),
      ),
      prefix: "",
      suffix: "",
      start: 0,
    },
    content: Array.map(turns, turnParagraph),
  });

const isNameNode = (node: JSONContent) =>
  node.type === "text" && node.marks?.length === 1 && node.marks[0]?.type === BOLD_MARK_TYPE;

const isPlainTextNode = (node: JSONContent) =>
  node.type === "text" && (node.marks === undefined || node.marks.length === 0);

const paragraphTurn = (paragraph: JSONContent) => {
  const [head, ...rest] = paragraph.type === "paragraph" ? (paragraph.content ?? []) : [];

  if (head === undefined || !isNameNode(head) || !Array.every(rest, isPlainTextNode)) {
    return Option.none<CallQuoteTurn>();
  }

  const words = Array.join(
    Array.map(rest, (node) => node.text ?? ""),
    "",
  );

  return Option.liftPredicate(
    {
      name: (head.text ?? "").trim(),
      text: words.slice(CALL_QUOTE_NAME_SEPARATOR.length).trim(),
    },
    ({ name, text }) =>
      words.startsWith(CALL_QUOTE_NAME_SEPARATOR) && name.length > 0 && text.length > 0,
  );
};

export const callQuoteTurns = (quote: JSONContent) =>
  pipe(
    Option.liftPredicate(quote.content ?? [], Array.isNonEmptyArray),
    Option.flatMap((paragraphs) => Option.all(Array.map(paragraphs, paragraphTurn))),
    Option.filter(Array.isNonEmptyArray),
  );

export const isCallQuoteNode = (node: JSONContent) =>
  isQuoteNode(node) &&
  pipe(
    Either.getRight(decodeQuoteAttrs(node.attrs)),
    Option.exists(({ source }) => source.kind === "call"),
  );

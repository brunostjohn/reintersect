import type { JSONContent } from "@tiptap/core";
import { Array, Either, Option, pipe } from "effect";
import { TEXT_ANCHOR_EXACT_MAX_LENGTH } from "#isomorphic/anchor/index.ts";
import { textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { decodeQuoteAttrs, isQuoteNode, type QuoteCallSummarySource, quoteNode } from "./attrs";

interface CallSummaryQuoteNodeOptions {
  readonly source: QuoteCallSummarySource;
  readonly lines: Array.NonEmptyReadonlyArray<string>;
}

export const makeCallSummaryQuoteNode = ({ source, lines }: CallSummaryQuoteNodeOptions) =>
  quoteNode({
    source,
    anchor: {
      exact: Array.join(lines, " ").slice(0, TEXT_ANCHOR_EXACT_MAX_LENGTH),
      prefix: "",
      suffix: "",
      start: 0,
    },
    content: Array.map(lines, textParagraphNode),
  });

const isPlainTextNode = (node: JSONContent) =>
  node.type === "text" && (node.marks === undefined || node.marks.length === 0);

const paragraphLine = (paragraph: JSONContent) =>
  pipe(
    Option.liftPredicate(paragraph.type === "paragraph" ? (paragraph.content ?? []) : [], (nodes) =>
      Array.every(nodes, isPlainTextNode),
    ),
    Option.map((texts) =>
      pipe(
        texts,
        Array.map(({ text }) => text ?? ""),
        Array.join(""),
        (line) => line.trim(),
      ),
    ),
    Option.filter((line) => line.length > 0),
  );

export const callSummaryQuoteLines = (quote: JSONContent) =>
  pipe(
    Option.liftPredicate(quote.content ?? [], Array.isNonEmptyArray),
    Option.flatMap((paragraphs) => Option.all(Array.map(paragraphs, paragraphLine))),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );

export const isCallSummaryQuoteNode = (node: JSONContent) =>
  isQuoteNode(node) &&
  pipe(
    Either.getRight(decodeQuoteAttrs(node.attrs)),
    Option.exists(({ source }) => source.kind === "callSummary"),
  );

import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/contentTypes.ts";
import {
  formatConversationPermalinkHash,
  formatReplyPermalinkHash,
} from "@reintersect/effect/schema/replyPermalink";
import { Either, Match, Schema } from "effect";
import { type TextAnchor, TextAnchorSchema } from "#isomorphic/anchor/index.ts";
import { REI_CLIPBOARD_ORIGIN_ATTRIBUTE } from "#isomorphic/clipboardOrigin.ts";

export const QUOTABLE_CONTENT_TYPES: ReadonlySet<TiptapContentType> = new Set([
  "comments",
  "posts",
]);

export const QUOTE_NODE_TYPE = "quote";

const QUOTE_SOURCE_ATTRIBUTE = "data-quote-source";
const QUOTE_ANCHOR_ATTRIBUTE = "data-quote-anchor";

export const QUOTE_CLIPBOARD_SELECTOR = `div[${REI_CLIPBOARD_ORIGIN_ATTRIBUTE}][${QUOTE_SOURCE_ATTRIBUTE}]`;

export const QUOTE_SOURCE_KINDS = ["post", "reply"] as const;

export const QuoteSourceKindSchema = Schema.Literal(...QUOTE_SOURCE_KINDS);

export const QuoteSourceSchema = Schema.Struct({
  kind: QuoteSourceKindSchema,
  id: Schema.String.pipe(Schema.nonEmptyString()),
});

export const QuoteAttrsSchema = Schema.Struct({
  source: QuoteSourceSchema,
  anchor: TextAnchorSchema,
});

export type QuoteSourceKind = typeof QuoteSourceKindSchema.Type;
export type QuoteSource = typeof QuoteSourceSchema.Type;
export type QuoteAttrs = typeof QuoteAttrsSchema.Type;

export const decodeQuoteAttrs = Schema.decodeUnknownEither(QuoteAttrsSchema, { errors: "all" });

const QuoteJsonAttributeSchema = Schema.NullOr(Schema.parseJson());

const jsonAttribute = (element: HTMLElement, name: string) =>
  Either.getOrNull(Schema.decodeEither(QuoteJsonAttributeSchema)(element.getAttribute(name)));

export const quoteAttrsFromHtml = (element: HTMLElement): Record<string, unknown> => ({
  source: jsonAttribute(element, QUOTE_SOURCE_ATTRIBUTE),
  anchor: jsonAttribute(element, QUOTE_ANCHOR_ATTRIBUTE),
});

export const quoteClipboardAttributes = (attrs: QuoteAttrs): Record<string, string> => ({
  [QUOTE_SOURCE_ATTRIBUTE]: JSON.stringify(attrs.source),
  [QUOTE_ANCHOR_ATTRIBUTE]: JSON.stringify(attrs.anchor),
});

export const quoteAttrsToHtml = (attrs: QuoteAttrs): Record<string, string> => ({
  "data-quote": "",
  ...quoteClipboardAttributes(attrs),
});

export const isQuoteClipboardHtml = (element: HTMLElement) =>
  Either.isRight(decodeQuoteAttrs(quoteAttrsFromHtml(element)));

export const quoteSourceHash = (source: QuoteSource) =>
  Match.value(source.kind).pipe(
    Match.when("post", () => formatConversationPermalinkHash(source.id)),
    Match.when("reply", () => formatReplyPermalinkHash({ replyId: source.id })),
    Match.exhaustive,
  );

export const quoteSourceLabel = (source: QuoteSource) =>
  Match.value(source.kind).pipe(
    Match.when("post", () => "Open the original post"),
    Match.when("reply", () => "Open this reply in the thread"),
    Match.exhaustive,
  );

const quoteSourceCaption = (source: QuoteSource) =>
  Match.value(source.kind).pipe(
    Match.when("post", () => "Quoting a post:"),
    Match.when("reply", () => "Quoting a reply:"),
    Match.exhaustive,
  );

export const quoteCaption = (attrs: unknown) =>
  Either.match(decodeQuoteAttrs(attrs), {
    onLeft: () => "Quoting:",
    onRight: ({ source }) => quoteSourceCaption(source),
  });

interface QuoteNodeOptions {
  readonly source: QuoteSource;
  readonly anchor: TextAnchor;
  readonly content: readonly JSONContent[];
}

export const quoteNode = ({ source, anchor, content }: QuoteNodeOptions): JSONContent => ({
  type: QUOTE_NODE_TYPE,
  attrs: { source, anchor },
  content: [...content],
});

export const isQuoteNode = (node: JSONContent) => node.type === QUOTE_NODE_TYPE;

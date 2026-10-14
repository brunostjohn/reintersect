import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/contentTypes.ts";
import {
  anchoredCallRecapPath,
  CallSummaryTargetSchema,
} from "@reintersect/effect/schema/externalReferences";
import {
  formatConversationPermalinkHash,
  formatReplyPermalinkHash,
} from "@reintersect/effect/schema/replyPermalink";
import { formatVideoTimestamp, videoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { Either, Match, Schema } from "effect";
import { type TextAnchor, TextAnchorSchema } from "#isomorphic/anchor/index.ts";
import { REI_CLIPBOARD_ORIGIN_ATTRIBUTE } from "#isomorphic/clipboardOrigin.ts";
import { VideoMomentAttrsSchema } from "#isomorphic/video/attrs.ts";

export const QUOTABLE_CONTENT_TYPES: ReadonlySet<TiptapContentType> = new Set([
  "comments",
  "messages",
  "posts",
]);

export const QUOTE_NODE_TYPE = "quote";

const QUOTE_SOURCE_ATTRIBUTE = "data-quote-source";
const QUOTE_ANCHOR_ATTRIBUTE = "data-quote-anchor";

export const QUOTE_CLIPBOARD_SELECTOR = `div[${REI_CLIPBOARD_ORIGIN_ATTRIBUTE}][${QUOTE_SOURCE_ATTRIBUTE}]`;

const QUOTE_CONVERSATION_SOURCE_KINDS = ["post", "reply"] as const;

export const QUOTE_SOURCE_KINDS = [
  ...QUOTE_CONVERSATION_SOURCE_KINDS,
  "video",
  "call",
  "callMessage",
  "callSummary",
] as const;

export const CALL_QUOTE_MAX_SEGMENT_SPAN = 60;

export const QuoteSourceKindSchema = Schema.Literal(...QUOTE_SOURCE_KINDS);

export const QuoteConversationSourceSchema = Schema.Struct({
  kind: Schema.Literal(...QUOTE_CONVERSATION_SOURCE_KINDS),
  id: Schema.String.pipe(Schema.nonEmptyString()),
});

export const QuoteVideoSourceSchema = Schema.Struct({
  kind: Schema.Literal("video"),
  id: Schema.NonEmptyString,
  timeMs: VideoMomentAttrsSchema.fields.timeMs,
  label: VideoMomentAttrsSchema.fields.label,
});

export const QuoteCallSourceSchema = Schema.Struct({
  kind: Schema.Literal("call"),
  id: Schema.NonEmptyString,
  postId: Schema.NullOr(Schema.NonEmptyString),
  fromSeq: Schema.Int.pipe(Schema.nonNegative()),
  toSeq: Schema.Int.pipe(Schema.nonNegative()),
  startMs: Schema.Int.pipe(Schema.nonNegative()),
  spokenAt: Schema.NullOr(Schema.Int.pipe(Schema.positive())),
}).pipe(
  Schema.filter(
    ({ fromSeq, toSeq }) => toSeq >= fromSeq && toSeq - fromSeq <= CALL_QUOTE_MAX_SEGMENT_SPAN,
  ),
);

export const QuoteCallMessageSourceSchema = Schema.Struct({
  kind: Schema.Literal("callMessage"),
  id: Schema.NonEmptyString,
  callId: Schema.NonEmptyString,
  postId: Schema.NonEmptyString,
  teamSlug: Schema.NonEmptyString,
  authorName: Schema.NonEmptyString,
  sentAt: Schema.Int.pipe(Schema.positive()),
});

export const QuoteCallSummarySourceSchema = Schema.Struct({
  kind: Schema.Literal("callSummary"),
  id: Schema.NonEmptyString,
  postId: Schema.NonEmptyString,
  teamSlug: Schema.NonEmptyString,
  target: CallSummaryTargetSchema,
});

export const QuoteSourceSchema = Schema.Union(
  QuoteConversationSourceSchema,
  QuoteVideoSourceSchema,
  QuoteCallSourceSchema,
  QuoteCallMessageSourceSchema,
  QuoteCallSummarySourceSchema,
);

export const QuoteAttrsSchema = Schema.Struct({
  source: QuoteSourceSchema,
  anchor: TextAnchorSchema,
});

export type QuoteSourceKind = typeof QuoteSourceKindSchema.Type;
export type QuoteConversationSource = typeof QuoteConversationSourceSchema.Type;
export type QuoteVideoSource = typeof QuoteVideoSourceSchema.Type;
export type QuoteCallSource = typeof QuoteCallSourceSchema.Type;
export type QuoteCallMessageSource = typeof QuoteCallMessageSourceSchema.Type;
export type QuoteCallSummarySource = typeof QuoteCallSummarySourceSchema.Type;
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

const callMessageQuotePath = ({
  id,
  callId,
  postId,
  teamSlug,
}: Pick<QuoteCallMessageSource, "id" | "callId" | "postId" | "teamSlug">) =>
  `/circles/${encodeURIComponent(teamSlug)}/conversation/${encodeURIComponent(postId)}/call/${encodeURIComponent(callId)}/summary?pane=chat&message=${encodeURIComponent(id)}`;

export const quoteSourceHash = (source: QuoteSource) =>
  Match.value(source).pipe(
    Match.when({ kind: "post" }, ({ id }) => formatConversationPermalinkHash(id)),
    Match.when({ kind: "reply" }, ({ id }) => formatReplyPermalinkHash({ replyId: id })),
    Match.when({ kind: "video" }, ({ id, timeMs }) =>
      videoMomentSearch({ fileUploadId: id, timeMs }),
    ),
    Match.when({ kind: "call" }, () => undefined),
    Match.when({ kind: "callMessage" }, callMessageQuotePath),
    Match.when({ kind: "callSummary" }, ({ id, postId, teamSlug, target }) =>
      anchoredCallRecapPath({
        location: { callId: id, postId, teamSlug },
        anchor: { kind: "summary", target },
      }),
    ),
    Match.exhaustive,
  );

export const quoteSourceLabel = (source: QuoteSource) =>
  Match.value(source.kind).pipe(
    Match.when("post", () => "Open the original post"),
    Match.when("reply", () => "Open this reply in the thread"),
    Match.when("video", () => "Play this moment"),
    Match.when("call", () => "Open this moment in the call transcript"),
    Match.when("callMessage", () => "Open this message in the call chat"),
    Match.when("callSummary", () => "Open this in the call summary"),
    Match.exhaustive,
  );

const quoteSourceCaption = (source: QuoteSource) =>
  Match.value(source).pipe(
    Match.when({ kind: "post" }, () => "Quoting a post:"),
    Match.when({ kind: "reply" }, () => "Quoting a reply:"),
    Match.when(
      { kind: "video" },
      ({ timeMs }) => `Quoting the video at ${formatVideoTimestamp(timeMs)}:`,
    ),
    Match.when(
      { kind: "call" },
      ({ startMs }) => `Quoting the call at ${formatVideoTimestamp(startMs)}:`,
    ),
    Match.when(
      { kind: "callMessage" },
      ({ authorName }) => `Quoting ${authorName} in the call chat:`,
    ),
    Match.when({ kind: "callSummary" }, () => "Quoting the call summary:"),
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

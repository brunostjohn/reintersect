import type { JSONContent } from "@tiptap/core";
import type {
  QuoteCallMessageSource,
  QuoteCallSource,
  QuoteCallSummarySource,
  QuoteConversationSource,
  QuoteVideoSource,
} from "#isomorphic/index.ts";
import type {
  SlackCallResource,
  SlackCard,
  SlackContextBlock,
  SlackQuoteResource,
  SlackRenderContext,
} from "./types.ts";
import { connectViewQuoteKey } from "@reintersect/effect/schema";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import { Array, Either, Match, Option, pipe, Record } from "effect";
import { decodeQuoteAttrs } from "#isomorphic/index.ts";
import { UNSHARED_CALL_QUOTE_TEXT, UNSHARED_QUOTE_TEXT } from "#server/sharedQuotes.ts";
import { captionedQuote, flattenInline, quoteElements } from "./blocks.ts";
import { elementsMrkdwn } from "./fallback.ts";
import { boldText, joinDot } from "./format.ts";
import { glyphLine, richTextBlock } from "./kit.ts";
import { escapeMrkdwn, mrkdwnLink } from "./mrkdwn.ts";

type CallSource = QuoteCallSource | QuoteCallMessageSource | QuoteCallSummarySource;

type MessageSource = QuoteConversationSource | QuoteVideoSource;

const NOTICES: ReadonlyArray<string> = [UNSHARED_QUOTE_TEXT, UNSHARED_CALL_QUOTE_TEXT];

interface QuoteCardOptions {
  readonly context: SlackRenderContext;
  readonly node: JSONContent;
  readonly eyebrow: SlackContextBlock;
  readonly fallbackLead: string;
}

const quoteCard = ({ context, node, eyebrow, fallbackLead }: QuoteCardOptions): SlackCard => {
  const quoted = quoteElements(flattenInline(node.content, context));
  const collapsed = captionedQuote(node, context).items;

  return {
    key: Option.none(),
    blocks: [
      eyebrow,
      ...(Array.isNonEmptyReadonlyArray(quoted.items) ? [richTextBlock(quoted.items)] : []),
    ],
    why: Option.none(),
    collapsed,
    fallback: joinDot([escapeMrkdwn(fallbackLead), elementsMrkdwn(quoted.items)]),
  };
};

const callIdOf = (source: CallSource) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: ({ id }) => id,
      callMessage: ({ callId }) => callId,
      callSummary: ({ id }) => id,
    }),
  );

const callTitle = (call: SlackCallResource) =>
  pipe(
    Option.fromNullable(call.title?.trim()),
    Option.filter((title) => title.length > 0),
    Option.map(boldText),
  );

const callEyebrowText = (source: CallSource, call: SlackCallResource) => {
  const title = callTitle(call);
  const link = Option.match(Option.fromNullable(call.summaryUrl), {
    onNone: () => mrkdwnLink(call.url, "Open the call"),
    onSome: (url) => mrkdwnLink(url, "Open the summary"),
  });
  const lead = Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      call: ({ startMs }) =>
        `Quoting ${Option.getOrElse(title, () => "the call")} at ${formatVideoTimestamp(startMs)}`,
      callMessage: ({ authorName }) =>
        Option.match(title, {
          onNone: () => `Quoting ${escapeMrkdwn(authorName)} in the call chat`,
          onSome: (name) => `Quoting ${escapeMrkdwn(authorName)} in the ${name} chat`,
        }),
      callSummary: () =>
        Option.match(title, {
          onNone: () => "Quoting the call summary",
          onSome: (name) => `Quoting the ${name} summary`,
        }),
    }),
  );

  return joinDot([lead, link]);
};

interface SourceCardOptions<S> {
  readonly context: SlackRenderContext;
  readonly node: JSONContent;
  readonly source: S;
}

const callQuoteCard = ({ context, node, source }: SourceCardOptions<CallSource>) =>
  Option.map(Record.get(context.resources.calls, callIdOf(source)), (call) =>
    quoteCard({
      context,
      node,
      eyebrow: glyphLine({ context, glyph: "call", text: callEyebrowText(source, call) }),
      fallbackLead: `Quoting ${call.title ?? "the call"}`,
    }),
  );

interface ConversationQuoteCardOptions {
  readonly context: SlackRenderContext;
  readonly node: JSONContent;
  readonly quote: SlackQuoteResource;
  readonly open: string;
}

const conversationQuoteCard = ({ context, node, quote, open }: ConversationQuoteCardOptions) => {
  const lead = `Quoting ${boldText(quote.authorName)}`;
  const where = Option.match(Option.fromNullable(quote.conversationTitle), {
    onNone: () => [lead, mrkdwnLink(quote.url, open)],
    onSome: (title) => [`${lead} in ${mrkdwnLink(quote.url, title)}`],
  });

  return quoteCard({
    context,
    node,
    eyebrow: glyphLine({
      context,
      glyph: "quote",
      text: joinDot([...where, quote.editedSince ? "Edited since" : ""]),
    }),
    fallbackLead: `Quoting ${quote.authorName}`,
  });
};

const messageQuoteCard = ({ context, node, source }: SourceCardOptions<MessageSource>) =>
  Option.map(Record.get(context.resources.quotes, connectViewQuoteKey(source)), (quote) =>
    Match.value(source).pipe(
      Match.discriminatorsExhaustive("kind")({
        video: ({ timeMs }) =>
          quoteCard({
            context,
            node,
            eyebrow: glyphLine({
              context,
              glyph: "video",
              text: joinDot([
                `Quoting the video at ${formatVideoTimestamp(timeMs)}`,
                mrkdwnLink(quote.url, "Play this moment"),
              ]),
            }),
            fallbackLead: `Quoting the video at ${formatVideoTimestamp(timeMs)}`,
          }),
        post: () => conversationQuoteCard({ context, node, quote, open: "Open the conversation" }),
        reply: () => conversationQuoteCard({ context, node, quote, open: "Open the reply" }),
      }),
    ),
  );

const sourceOf = (node: JSONContent) =>
  Option.map(Either.getRight(decodeQuoteAttrs(node.attrs)), ({ source }) => source);

export const quoteNodeCard = (context: SlackRenderContext, node: JSONContent) =>
  Option.flatMap(sourceOf(node), (source) =>
    Match.value(source).pipe(
      Match.withReturnType<Option.Option<SlackCard>>(),
      Match.discriminator("kind")("call", "callMessage", "callSummary", (call) =>
        callQuoteCard({ context, node, source: call }),
      ),
      Match.discriminator("kind")("post", "reply", "video", (message) =>
        messageQuoteCard({ context, node, source: message }),
      ),
      Match.exhaustive,
    ),
  );

const noticeText = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === "blockquote"),
    Option.flatMap(({ content }) => Option.fromNullable(content)),
    Option.filter((children) => children.length === 1),
    Option.flatMap(Array.head),
    Option.flatMap(({ content }) => Option.fromNullable(content)),
    Option.filter((children) => children.length === 1),
    Option.flatMap(Array.head),
    Option.flatMap(({ text }) => Option.fromNullable(text)),
    Option.filter((text) => Array.contains(NOTICES, text)),
  );

export const noticeCard = (context: SlackRenderContext, node: JSONContent) =>
  Option.map(
    noticeText(node),
    (notice): SlackCard => ({
      key: Option.none(),
      blocks: [
        glyphLine({
          context,
          glyph: notice === UNSHARED_CALL_QUOTE_TEXT ? "call" : "quote",
          text: escapeMrkdwn(notice),
        }),
      ],
      why: Option.none(),
      collapsed: quoteElements(flattenInline(node.content, context)).items,
      fallback: escapeMrkdwn(notice),
    }),
  );

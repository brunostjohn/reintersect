import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { PrivateQuoteOptions } from "./types.ts";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { actorIdentity, UNKNOWN_MEMBER_NAME } from "@reintersect/effect/utils";
import {
  callQuoteTurns,
  decodeQuoteAttrs,
  plainTextFromContent,
} from "@reintersect/tiptap/isomorphic";
import { Array, DateTime, Effect, Either, Match, Option, String } from "effect";
import { resolveQuote } from "#circleAgent/visualReply/quotes";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { presentText } from "./privateMarkup.ts";

const QUOTE_TIME_FORMAT = {
  locale: "en-GB",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} as const;

interface QuoteTurn {
  readonly name: Option.Option<string>;
  readonly text: string;
}

const timeLabel = (date: Date, zone: DateTime.TimeZone) =>
  DateTime.format(DateTime.unsafeMakeZoned(date, { timeZone: zone }), QUOTE_TIME_FORMAT);

const blockquote = (text: string) =>
  Array.join(
    Array.map(String.split(text, "\n"), (line) => (line.length === 0 ? ">" : `> ${line}`)),
    "\n",
  );

interface QuoteMarkdownOptions {
  readonly turns: ReadonlyArray<QuoteTurn>;
  readonly at: Option.Option<string>;
}

const quoteMarkdown = ({ turns, at }: QuoteMarkdownOptions) =>
  blockquote(
    Array.join(
      Array.map(turns, ({ name, text }, index) => {
        const speaker = Array.join(
          Array.getSomes([
            Option.map(name, (shown) => `**${shown}**`),
            Option.map(
              Option.filter(at, () => index === 0),
              (shown) => `(${shown})`,
            ),
          ]),
          " ",
        );

        return String.isEmpty(speaker) ? text : `${speaker}: ${text}`;
      }),
      "\n\n",
    ),
  );

interface QuoteSourceOptions<Source> {
  readonly quote: JSONContent;
  readonly source: Source;
  readonly zone: DateTime.TimeZone;
}

const callQuote = ({ quote, source, zone }: QuoteSourceOptions<QuoteCallSource>) =>
  Option.match(callQuoteTurns(quote), {
    onNone: () => "",
    onSome: (turns) =>
      quoteMarkdown({
        turns: Array.map(turns, ({ name, text }) => ({ name: Option.some(name), text })),
        at: Option.some(
          Option.match(Option.fromNullable(source.spokenAt), {
            onNone: () => formatVideoTimestamp(source.startMs),
            onSome: (spokenAt) => timeLabel(new Date(spokenAt), zone),
          }),
        ),
      }),
  });

interface MessageSource {
  readonly kind: "post" | "reply";
  readonly id: string;
}

const messageAuthor = Effect.fn("circleAgent.dmReach.messageAuthor")(function* ({
  kind,
  id,
}: MessageSource) {
  const db = yield* PrismaService;

  const select = { createdAt: true, author: { select: ACTOR_IDENTITY_SELECT } } as const;
  const row = yield* Match.value(kind).pipe(
    Match.when("reply", () =>
      db.teamMessageBoardPostComment
        .findUnique({
          where: { id, ...PUBLISHED_COMMENT },
          select: { ...select, saidAt: true },
        })
        .pipe(
          Effect.map((found) =>
            Option.map(Option.fromNullable(found), ({ saidAt, createdAt, author }) => ({
              at: saidAt ?? createdAt,
              author,
            })),
          ),
        ),
    ),
    Match.orElse(() =>
      db.teamMessageBoardPost.findUnique({ where: { id }, select }).pipe(
        Effect.map((found) =>
          Option.map(Option.fromNullable(found), ({ createdAt, author }) => ({
            at: createdAt,
            author,
          })),
        ),
      ),
    ),
  );

  return Option.map(row, ({ at, author }) => ({
    at,
    name: Option.filter(
      presentText(actorIdentity(author).name),
      (name) => name !== UNKNOWN_MEMBER_NAME,
    ),
  }));
});

const messageQuote = Effect.fn("circleAgent.dmReach.messageQuote")(function* ({
  quote,
  source,
  zone,
}: QuoteSourceOptions<MessageSource>) {
  const author = yield* messageAuthor(source).pipe(
    Effect.catchTag("PrismaConnectionError", () => Effect.succeedNone),
  );
  const text = plainTextFromContent(quote);

  if (String.isEmpty(text)) return "";

  return quoteMarkdown({
    turns: [{ name: Option.flatMap(author, ({ name }) => name), text }],
    at: Option.map(author, ({ at }) => timeLabel(at, zone)),
  });
});

export const privateQuote = Effect.fn("circleAgent.dmReach.privateQuote")(function* ({
  tag,
  audience,
  zone,
}: PrivateQuoteOptions) {
  const resolved = yield* Effect.transposeMapOption(audience, (readers) =>
    resolveQuote({ attrs: tag.attrs, audience: readers }),
  );
  const quoted = Option.flatMap(Option.flatten(resolved), (node) =>
    Option.map(Either.getRight(decodeQuoteAttrs(node.attrs)), (attrs) => ({
      quote: node,
      source: attrs.source,
    })),
  );

  if (Option.isNone(quoted)) return "";

  const { quote, source } = quoted.value;

  return yield* Match.value(source).pipe(
    Match.when({ kind: "call" }, (call) =>
      Effect.succeed(callQuote({ quote, source: call, zone })),
    ),
    Match.when({ kind: "reply" }, (reply) => messageQuote({ quote, source: reply, zone })),
    Match.when({ kind: "post" }, (post) => messageQuote({ quote, source: post, zone })),
    Match.orElse(() => Effect.succeed("")),
  );
});

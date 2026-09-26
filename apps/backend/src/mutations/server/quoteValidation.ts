import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { isDeepStrictEqual } from "node:util";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  hasQuotedMediaNodes,
  projectAnchorText,
  type QuoteSource,
  resolveTextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Match, Option, Schema } from "effect";

interface ValidateQuotesOptions {
  readonly content: JSONContent;
  readonly ctx: SessionCtx;
  readonly storedContent?: JSONContent;
}

interface QuoteSourceOptions {
  readonly source: QuoteSource;
  readonly ctx: SessionCtx;
}

const WHITESPACE_RUN_PATTERN = /\s+/gu;

const normalizeQuotedText = (text: string) =>
  text.toLowerCase().replace(WHITESPACE_RUN_PATTERN, " ").trim();

const invalidContent = (message: string) =>
  new InvalidArgumentException({ argumentName: "content", message });

const unreadableQuote = () => invalidContent("Quotes must reference a conversation you can read");

const MentionIdentitySchema = Schema.Struct({ id: Schema.String, itemType: Schema.String });
const ReferenceIdentitySchema = Schema.Struct({ url: Schema.String });

const mentionIdentities = (node: JSONContent): readonly string[] => [
  ...(node.type === "mention"
    ? Array.fromOption(
        Schema.decodeUnknownOption(MentionIdentitySchema)(node.attrs).pipe(
          Option.map(({ id, itemType }) => `${itemType}:${id}`),
        ),
      )
    : []),
  ...Array.flatMap(node.content ?? [], mentionIdentities),
];

const referenceIdentities = (node: JSONContent): readonly string[] => [
  ...(node.type === "externalReference"
    ? Array.fromOption(
        Schema.decodeUnknownOption(ReferenceIdentitySchema)(node.attrs).pipe(
          Option.map(({ url }) => url),
        ),
      )
    : []),
  ...Array.flatMap(node.content ?? [], referenceIdentities),
];

const embedsOnlySourceNodes = (quote: JSONContent, sourceContent: JSONContent) => {
  const sourceMentions = HashSet.fromIterable(mentionIdentities(sourceContent));
  const sourceReferences = HashSet.fromIterable(referenceIdentities(sourceContent));

  return (
    Array.every(mentionIdentities(quote), (key) => HashSet.has(sourceMentions, key)) &&
    Array.every(referenceIdentities(quote), (key) => HashSet.has(sourceReferences, key))
  );
};

const changedQuote = () => invalidContent("The quoted text has changed. Select it again.");

const loadQuoteSourceContent = Effect.fn("quoteValidation.loadSourceContent")(function* ({
  source,
  ctx,
}: QuoteSourceOptions) {
  const tx = yield* TransactionService;

  const row = yield* Match.value(source.kind).pipe(
    Match.when("post", () =>
      tx.run(
        inAccessibleTeamBySession(ctx)(builder.teamMessageBoardPost)
          .where("id", "=", source.id)
          .one(),
      ),
    ),
    Match.when("reply", () =>
      tx.run(
        builder.teamMessageBoardPostComment
          .where("id", "=", source.id)
          .whereExists("post", inAccessibleTeamBySession(ctx))
          .one(),
      ),
    ),
    Match.exhaustive,
  );

  return yield* Option.fromNullable(row).pipe(
    Option.map(({ content }) => content as JSONContent),
    Effect.mapError(unreadableQuote),
  );
});

const validateQuote = Effect.fn("quoteValidation.validateQuote")(function* (
  quote: JSONContent,
  ctx: SessionCtx,
) {
  const { source, anchor } = yield* decodeQuoteAttrs(quote.attrs).pipe(
    Effect.mapError(() => invalidContent("Quote attributes are invalid")),
  );

  if (hasQuotedMediaNodes(quote))
    return yield* invalidContent("Quotes cannot contain files or images");

  const sourceContent = yield* loadQuoteSourceContent({ source, ctx });
  const sourceText = projectAnchorText(sourceContent);
  const range = yield* Option.fromNullable(resolveTextAnchor({ text: sourceText, anchor })).pipe(
    Effect.mapError(changedQuote),
  );
  const quotedText = projectAnchorText({ type: "doc", content: quote.content ?? [] });

  if (
    range.start !== anchor.start ||
    normalizeQuotedText(quotedText) !==
      normalizeQuotedText(sourceText.slice(range.start, range.end)) ||
    !embedsOnlySourceNodes(quote, sourceContent)
  )
    return yield* changedQuote();
});

export const validateQuotes = Effect.fn("quoteValidation.validate")(function* ({
  content,
  ctx,
  storedContent,
}: ValidateQuotesOptions) {
  const quotes = getQuoteNodes(content);
  const storedQuotes = getQuoteNodes(storedContent);
  const changedQuotes = Array.filter(
    quotes,
    (quote) => !Array.some(storedQuotes, (stored) => isDeepStrictEqual(stored, quote)),
  );

  yield* Effect.forEach(changedQuotes, (quote) => validateQuote(quote, ctx), { discard: true });

  return quotes.length;
});

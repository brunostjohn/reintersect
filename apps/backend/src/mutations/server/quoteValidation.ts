import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { PostedCallQuote } from "#mutations/server/callQuoteValidation";
import { isDeepStrictEqual } from "node:util";
import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { hasAccessToFile } from "@reintersect/effect/services";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  hasQuotedMediaNodes,
  projectAnchorText,
  type QuoteConversationSource,
  type QuoteVideoSource,
  resolveTextAnchor,
  type TextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Match, Option, Schema } from "effect";
import { loadCallMessageQuoteContent } from "#mutations/server/callMessageQuoteValidation";
import { normalizeQuotedText, validateCallQuote } from "#mutations/server/callQuoteValidation";
import { validateCallSummaryQuote } from "#mutations/server/callSummaryQuoteValidation";

interface ValidateQuotesOptions {
  readonly content: JSONContent;
  readonly ctx: SessionCtx;
  readonly storedContent?: JSONContent;
}

interface QuoteSourceOptions {
  readonly source: QuoteConversationSource;
  readonly ctx: SessionCtx;
}

interface VideoQuoteOptions {
  readonly quote: JSONContent;
  readonly source: QuoteVideoSource;
  readonly ctx: SessionCtx;
}

interface AnchoredQuoteOptions {
  readonly quote: JSONContent;
  readonly anchor: TextAnchor;
  readonly sourceContent: JSONContent;
}

const TRANSCRIPT_CUE_TOLERANCE_MS = 1000;

const TRANSCRIPT_EMBEDS: JSONContent = { type: "doc" };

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

const unreadableVideoQuote = () =>
  invalidContent("Quotes must reference a moment in a video you can read");

const unmatchedTranscript = () =>
  invalidContent("Quoted text must match the transcript at that moment");

const validateVideoQuote = Effect.fn("quoteValidation.validateVideoQuote")(function* ({
  quote,
  source,
  ctx,
}: VideoQuoteOptions) {
  const db = yield* PrismaService;

  yield* hasAccessToFile({ fileId: source.id, memberId: ctx.memberId }).pipe(
    Effect.catchTags({
      NotAllowedError: () => Effect.fail(unreadableVideoQuote()),
      NotFoundError: () => Effect.fail(unreadableVideoQuote()),
    }),
  );

  const asset = yield* db.videoAsset.findUnique({
    where: { fileUploadId: source.id },
    select: {
      cues: {
        where: {
          startMs: { lte: source.timeMs + TRANSCRIPT_CUE_TOLERANCE_MS },
          endMs: { gte: source.timeMs - TRANSCRIPT_CUE_TOLERANCE_MS },
        },
        select: { text: true },
      },
    },
  });
  const cues = yield* Option.fromNullable(asset).pipe(
    Option.map((row) => row.cues),
    Effect.mapError(unreadableVideoQuote),
  );
  const quotedText = normalizeQuotedText(
    projectAnchorText({ type: "doc", content: quote.content ?? [] }),
  );

  const matchesTranscript =
    Array.some(cues, ({ text }) => normalizeQuotedText(text) === quotedText) &&
    embedsOnlySourceNodes(quote, TRANSCRIPT_EMBEDS);

  if (!matchesTranscript) return yield* unmatchedTranscript();
});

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

const matchAnchoredQuote = Effect.fn("quoteValidation.matchAnchoredQuote")(function* ({
  quote,
  anchor,
  sourceContent,
}: AnchoredQuoteOptions) {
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

const validateQuote = Effect.fn("quoteValidation.validateQuote")(function* (
  quote: JSONContent,
  ctx: SessionCtx,
) {
  const { source, anchor } = yield* decodeQuoteAttrs(quote.attrs).pipe(
    Effect.mapError(() => invalidContent("Quote attributes are invalid")),
  );

  if (hasQuotedMediaNodes(quote))
    return yield* invalidContent("Quotes cannot contain files or images");

  if (source.kind === "video") {
    return yield* validateVideoQuote({ quote, source, ctx }).pipe(Effect.as(Option.none()));
  }
  if (source.kind === "call") {
    return yield* validateCallQuote({ quote, source, ctx }).pipe(
      Effect.map((posted) => Option.some<PostedCallQuote>(posted)),
    );
  }
  if (source.kind === "callSummary") {
    return yield* validateCallSummaryQuote({ quote, source, anchor, ctx }).pipe(
      Effect.as(Option.some<PostedCallQuote>({ source: "summary", callId: source.id })),
    );
  }
  if (source.kind === "callMessage") {
    return yield* loadCallMessageQuoteContent({ source, ctx }).pipe(
      Effect.flatMap((sourceContent) => matchAnchoredQuote({ quote, anchor, sourceContent })),
      Effect.as(Option.some<PostedCallQuote>({ source: "chat", callId: source.callId })),
    );
  }

  return yield* loadQuoteSourceContent({ source, ctx }).pipe(
    Effect.flatMap((sourceContent) => matchAnchoredQuote({ quote, anchor, sourceContent })),
    Effect.as(Option.none()),
  );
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

  const callQuotes = yield* Effect.forEach(changedQuotes, (quote) => validateQuote(quote, ctx));

  return { count: quotes.length, callQuotes: Array.getSomes(callQuotes) };
});

import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { PostedCallQuote } from "#mutations/server/callQuoteValidation";
import { isDeepStrictEqual } from "node:util";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  hasQuotedMediaNodes,
  mapQuoteNodes,
  projectAnchorText,
  type QuoteConversationSource,
  type QuoteSource,
  type TextAnchor,
  textAnchorEquivalence,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { hasActiveTeamMemberBySession, inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { Array, Effect, Match, Option, pipe } from "effect";
import { loadConnectedQuoteSource } from "#connect/quoteSource";
import { canonicalizeAnchor } from "#mutations/server/anchorCanonicalization";
import { loadCallMessageQuoteContent } from "#mutations/server/callMessageQuoteValidation";
import { normalizeQuotedText, validateCallQuote } from "#mutations/server/callQuoteValidation";
import { validateCallSummaryQuote } from "#mutations/server/callSummaryQuoteValidation";
import { embedsOnlySourceNodes, normalizeQuoteLinksToSource } from "#mutations/server/quoteEmbeds";
import { validateVideoQuote } from "#mutations/server/videoQuoteValidation";

interface ValidateQuotesOptions {
  readonly content: JSONContent;
  readonly ctx: SessionCtx;
  readonly storedContent?: JSONContent;
}

interface QuoteSourceOptions {
  readonly source: QuoteConversationSource;
  readonly ctx: SessionCtx;
}

interface AnchoredQuoteOptions {
  readonly quote: JSONContent;
  readonly anchor: TextAnchor;
  readonly sourceContent: JSONContent;
  readonly kind: QuoteSource["kind"];
}

interface RewriteAnchorOptions {
  readonly quote: JSONContent;
  readonly current: TextAnchor;
  readonly canonical: TextAnchor;
}

const invalidContent = (message: string) =>
  new InvalidArgumentException({ argumentName: "content", message });

const unreadableQuote = () => invalidContent("Quotes must reference a conversation you can read");

const changedQuote = () => invalidContent("The quoted text has changed. Select it again.");

const withAnchor = ({ quote, current, canonical }: RewriteAnchorOptions) =>
  textAnchorEquivalence(current, canonical)
    ? quote
    : { ...quote, attrs: { ...quote.attrs, anchor: canonical } };

interface MirroredQuoteEmbedsOptions {
  readonly quote: JSONContent;
  readonly sourceContent: JSONContent;
}

const normalizeMirroredQuoteEmbeds = ({
  quote,
  sourceContent,
}: MirroredQuoteEmbedsOptions): JSONContent => {
  if (
    (quote.type === "mention" || quote.type === "externalReference") &&
    !embedsOnlySourceNodes(quote, sourceContent)
  ) {
    return {
      type: "text",
      text: projectAnchorText(quote),
      ...(quote.marks ? { marks: quote.marks } : {}),
    };
  }

  return quote.content
    ? {
        ...quote,
        content: Array.map(quote.content, (node) =>
          normalizeMirroredQuoteEmbeds({ quote: node, sourceContent }),
        ),
      }
    : quote;
};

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
          .where("uploadStaged", "=", false)
          .where(({ or, exists }) =>
            or(
              exists("post", inAccessibleTeamBySession(ctx)),
              exists("team", hasActiveTeamMemberBySession(ctx)),
            ),
          )
          .one(),
      ),
    ),
    Match.exhaustive,
  );

  const readable = yield* Option.match(Option.fromNullable(row), {
    onNone: () => loadConnectedQuoteSource({ source, ctx }),
    onSome: ({ content }) =>
      Effect.succeed(Option.some({ source, content: content as JSONContent })),
  });

  return yield* readable.pipe(Effect.mapError(unreadableQuote));
});

const matchAnchoredQuote = Effect.fn("quoteValidation.matchAnchoredQuote")(function* ({
  quote,
  anchor,
  sourceContent,
  kind,
}: AnchoredQuoteOptions) {
  const sourceText = projectAnchorText(sourceContent);
  const resolution = yield* canonicalizeAnchor({ text: sourceText, anchor, kind });
  if (resolution._tag !== "canonical") return yield* changedQuote();

  const { start } = resolution.anchor;
  const quotedText = projectAnchorText({ type: "doc", content: quote.content ?? [] });

  if (
    normalizeQuotedText(quotedText) !==
      normalizeQuotedText(sourceText.slice(start, start + anchor.exact.length)) ||
    !embedsOnlySourceNodes(quote, sourceContent)
  )
    return yield* changedQuote();

  return resolution.anchor;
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
    yield* validateVideoQuote({ quote, source, ctx });
    return { quote, callQuote: Option.none<PostedCallQuote>() };
  }
  if (source.kind === "call") {
    const posted = yield* validateCallQuote({ quote, source, ctx });
    return { quote, callQuote: Option.some<PostedCallQuote>(posted) };
  }
  if (source.kind === "callSummary") {
    yield* validateCallSummaryQuote({ quote, source, anchor, ctx });
    return {
      quote,
      callQuote: Option.some<PostedCallQuote>({ source: "summary", callId: source.id }),
    };
  }
  if (source.kind === "callMessage") {
    const sourceContent = yield* loadCallMessageQuoteContent({ source, ctx });
    const canonical = yield* matchAnchoredQuote({
      quote,
      anchor,
      sourceContent,
      kind: source.kind,
    });
    return {
      quote: withAnchor({ quote, current: anchor, canonical }),
      callQuote: Option.some<PostedCallQuote>({ source: "chat", callId: source.callId }),
    };
  }

  const resolved = yield* loadQuoteSourceContent({ source, ctx });
  const sourceLinkedQuote = normalizeQuoteLinksToSource(quote, resolved.content);
  const normalized =
    resolved.source.id === source.id
      ? sourceLinkedQuote
      : {
          ...normalizeMirroredQuoteEmbeds({
            quote: sourceLinkedQuote,
            sourceContent: resolved.content,
          }),
          attrs: { ...quote.attrs, source: resolved.source },
        };
  const canonical = yield* matchAnchoredQuote({
    quote: normalized,
    anchor,
    sourceContent: resolved.content,
    kind: source.kind,
  });

  return {
    quote: withAnchor({
      quote: normalized,
      current: anchor,
      canonical,
    }),
    callQuote: Option.none<PostedCallQuote>(),
  };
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

  const validated = yield* Effect.forEach(changedQuotes, (quote) => validateQuote(quote, ctx));
  const rewritten = Array.zip(changedQuotes, validated);
  const canonicalContent = mapQuoteNodes(content, (quote) =>
    pipe(
      Array.findFirst(rewritten, ([original]) => original === quote),
      Option.match({ onNone: () => quote, onSome: ([, result]) => result.quote }),
    ),
  );

  return {
    count: quotes.length,
    callQuotes: Array.getSomes(Array.map(validated, (result) => result.callQuote)),
    content: canonicalContent,
  };
});

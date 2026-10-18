import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { isDeepStrictEqual } from "node:util";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  mapQuoteNodes,
  type QuoteSource,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { Array, Effect, Either, Option, pipe } from "effect";
import {
  type PostedCallQuote,
  unreadableCallQuote,
  validateDmCallQuote,
} from "#mutations/server/callQuoteValidation";
import { validateQuotes } from "#mutations/server/quoteValidation";

const CIRCLE_CALL_QUOTE_KINDS: ReadonlySet<QuoteSource["kind"]> = new Set([
  "callMessage",
  "callSummary",
]);

interface ValidateDmQuotesOptions {
  readonly content: JSONContent;
  readonly storedContent?: JSONContent;
  readonly partnerMemberId: string;
  readonly ctx: SessionCtx;
}

export const validateDmQuotes = Effect.fn("dmQuoteValidation.validate")(function* ({
  content,
  storedContent,
  partnerMemberId,
  ctx,
}: ValidateDmQuotesOptions) {
  const tx = yield* TransactionService;

  const stored = getQuoteNodes(storedContent);
  const added = Array.filter(
    getQuoteNodes(content),
    (quote) => !Array.some(stored, (kept) => isDeepStrictEqual(kept, quote)),
  );
  const partnerSession = yield* Effect.cached(
    tx
      .run(
        builder.member
          .where("id", "=", partnerMemberId)
          .where("organizationId", "=", ctx.orgId)
          .one(),
      )
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.map(({ id, userId }) => ({ memberId: id, userId, orgId: ctx.orgId })),
      ),
  );

  const validated = yield* Effect.forEach(added, (quote) =>
    Effect.gen(function* () {
      const source = pipe(
        Either.getRight(decodeQuoteAttrs(quote.attrs)),
        Option.map((attrs) => attrs.source),
      );

      if (Option.isSome(source) && source.value.kind === "call") {
        const posted = yield* validateDmCallQuote({
          quote,
          source: source.value,
          partnerMemberId,
          ctx,
        });

        return { quote, callQuote: Option.some<PostedCallQuote>(posted) };
      }
      if (Option.exists(source, ({ kind }) => CIRCLE_CALL_QUOTE_KINDS.has(kind))) {
        return yield* unreadableCallQuote();
      }

      const alone = { type: "doc", content: [quote] };
      const forSender = yield* validateQuotes({ content: alone, ctx });

      if (Option.exists(source, ({ kind }) => kind === "video")) {
        yield* validateQuotes({ content: alone, ctx: yield* partnerSession });
      }

      return {
        quote: Option.getOrElse(Array.head(getQuoteNodes(forSender.content)), () => quote),
        callQuote: Option.none<PostedCallQuote>(),
      };
    }),
  );
  const rewritten = Array.zip(added, validated);

  return {
    content: mapQuoteNodes(content, (quote) =>
      pipe(
        Array.findFirst(rewritten, ([original]) => original === quote),
        Option.match({ onNone: () => quote, onSome: ([, result]) => result.quote }),
      ),
    ),
    callQuotes: Array.getSomes(Array.map(validated, ({ callQuote }) => callQuote)),
  };
});

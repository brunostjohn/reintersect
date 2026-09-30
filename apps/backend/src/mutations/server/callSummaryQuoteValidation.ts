import type { QuoteCallSummarySource, TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import {
  CallDebriefSchema,
  CallSummarySchema,
  callSummaryQuotableTexts,
  callSummaryQuoteMatches,
} from "@reintersect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  callSummaryQuoteLines,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { hasActiveTeamMemberBySession } from "@reintersect/zero/helpers";
import { Array, Effect, Option, pipe, Schema } from "effect";

const unreadableCallSummaryQuote = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quotes must reference a call summary you can read",
  });

const unmatchedCallSummary = () =>
  new InvalidArgumentException({
    argumentName: "content",
    message: "Quoted words must match the call summary",
  });

interface ValidateCallSummaryQuoteOptions {
  readonly quote: JSONContent;
  readonly source: QuoteCallSummarySource;
  readonly anchor: TextAnchor;
  readonly ctx: SessionCtx;
}

export const validateCallSummaryQuote = Effect.fn("callSummaryQuoteValidation.validate")(
  function* ({ quote, source, anchor, ctx }: ValidateCallSummaryQuoteOptions) {
    const tx = yield* TransactionService;

    const call = yield* tx
      .run(
        builder.call
          .where("id", "=", source.id)
          .where("postId", "=", source.postId)
          .whereExists("team", (team) =>
            hasActiveTeamMemberBySession(ctx)(team.where("slug", "=", source.teamSlug)),
          )
          .related("debrief", (debrief) => debrief.one())
          .one(),
      )
      .pipe(
        Effect.flatMap((row) =>
          Option.fromNullable(row).pipe(Effect.mapError(unreadableCallSummaryQuote)),
        ),
      );
    const summary = yield* Schema.decodeUnknown(CallSummarySchema)(call.summary).pipe(
      Effect.catchTag("ParseError", () => Effect.fail(unreadableCallSummaryQuote())),
    );
    const currentDebrief = pipe(
      Option.fromNullable(call.debrief),
      Option.filter(({ updatedAt }) =>
        Option.exists(Option.fromNullable(call.summaryAt), (summaryAt) => updatedAt >= summaryAt),
      ),
      Option.flatMap(({ debrief }) => Schema.decodeUnknownOption(CallDebriefSchema)(debrief)),
    );
    const lines = yield* callSummaryQuoteLines(quote).pipe(Effect.mapError(unmatchedCallSummary));

    const matches =
      anchor.exact === Array.join(lines, " ").slice(0, TEXT_ANCHOR_EXACT_MAX_LENGTH) &&
      callSummaryQuoteMatches({
        rows: callSummaryQuotableTexts({ summary, debrief: Option.getOrNull(currentDebrief) }),
        target: source.target,
        lines,
      });

    if (!matches) return yield* unmatchedCallSummary();
  },
);
